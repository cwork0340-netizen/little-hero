import { useCallback, useEffect, useRef, useState } from 'react'
import { apiCreate, apiRead, apiWrite, loadMeta, mergeProgress, saveMeta } from './cloud.js'

const PUSH_DELAY = 700      // 改完 0.7 秒後上傳（連續操作會合成一次）
const PULL_EVERY = 10000    // 每 10 秒看一次雲端有沒有新資料

// 狀態：
//   setup    還沒選要不要上雲端
//   local    選了「只存在這台」
//   syncing  上傳／下載中
//   synced   已同步
//   offline  連不上雲端（會自動重試）
//   missing  雲端找不到這個家庭
export function useCloudSync(initialState, prepare) {
  const [state, setRaw] = useState(initialState)
  const stateRef = useRef(initialState)
  const metaRef = useRef(loadMeta())
  const pending = useRef([])
  const busy = useRef(false)
  const timer = useRef(null)
  const [code, setCode] = useState(metaRef.current.code)
  const [status, setStatus] = useState(() => {
    const c = metaRef.current.code
    if (!c) return 'setup'
    if (c === 'local') return 'local'
    return 'syncing'
  })
  const [lastSynced, setLastSynced] = useState(null)

  const isCloud = () => {
    const c = metaRef.current.code
    return Boolean(c) && c !== 'local'
  }

  const setMeta = useCallback((patch) => {
    metaRef.current = { ...metaRef.current, ...patch }
    saveMeta(metaRef.current)
    if ('code' in patch) setCode(patch.code)
  }, [])

  const replace = useCallback((next) => {
    stateRef.current = next
    setRaw(next)
  }, [])

  const markSynced = useCallback(() => {
    setStatus('synced')
    setLastSynced(new Date())
  }, [])

  const push = useCallback(async () => {
    if (!isCloud() || busy.current) return
    if (!pending.current.length && !metaRef.current.dirty) return
    busy.current = true
    setStatus('syncing')
    try {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const sent = pending.current.length
        const snapshot = stateRef.current
        const res = await apiWrite(metaRef.current.code, snapshot, metaRef.current.etag)
        if (res.status === 200) {
          setMeta({ etag: res.etag })
          pending.current.splice(0, sent)
          if (pending.current.length) continue
          setMeta({ dirty: false })
          markSynced()
          return
        }
        if (res.status === 409) {
          // 別台先改了：拿雲端最新版，再把這台還沒上傳的動作重新套上去
          // 帳本兩邊合起來，所以這台記過的帳一定還在；設定類的動作再重新套一次
          const base = prepare(res.state)
          const replayed = pending.current.reduce((s, fn) => fn(s), base)
          const next = mergeProgress(replayed, snapshot)
          setMeta({ etag: res.etag })
          replace(next)
          continue
        }
        if (res.status === 404) {
          setStatus('missing')
          return
        }
        throw new Error(res.error || '上傳失敗')
      }
      setStatus('offline')
    } catch {
      setStatus('offline')
    } finally {
      busy.current = false
    }
  }, [markSynced, prepare, replace, setMeta])

  const schedulePush = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(push, PUSH_DELAY)
  }, [push])

  const pull = useCallback(async () => {
    if (!isCloud() || busy.current) return
    if (pending.current.length || metaRef.current.dirty) {
      push()
      return
    }
    busy.current = true
    try {
      const res = await apiRead(metaRef.current.code, metaRef.current.etag)
      if (res.status === 304) {
        markSynced()
      } else if (res.status === 200) {
        // 下載期間這台又有新動作：先不蓋掉，交給上傳時合併
        if (pending.current.length || metaRef.current.dirty) {
          schedulePush()
          return
        }
        const raw = res.state
        // 這台帳本上有、雲端還沒有的（例如上次上傳沒成功），一起留下來
        const base = mergeProgress(prepare(raw), stateRef.current)
        setMeta({ etag: res.etag })
        replace(base)
        markSynced()
        // prepare 可能補上了「今天」的清單、或這台有雲端沒有的帳，要再傳上去
        if (JSON.stringify(base) !== JSON.stringify(raw)) {
          setMeta({ dirty: true })
          schedulePush()
        }
      } else if (res.status === 404) {
        setStatus('missing')
      } else {
        setStatus('offline')
      }
    } catch {
      setStatus('offline')
    } finally {
      busy.current = false
    }
  }, [markSynced, prepare, push, replace, schedulePush, setMeta])

  // 跟 React 的 setState 用法一樣；雲端模式下會記住這個動作並安排上傳
  const setState = useCallback((updater) => {
    const next = typeof updater === 'function' ? updater(stateRef.current) : updater
    if (next === stateRef.current) return
    replace(next)
    if (isCloud()) {
      if (typeof updater === 'function') pending.current.push(updater)
      setMeta({ dirty: true })
      schedulePush()
    }
  }, [replace, schedulePush, setMeta])

  // 開啟時：有沒傳完的就先傳，否則抓最新
  useEffect(() => {
    if (!isCloud()) return undefined
    if (metaRef.current.dirty) push()
    else pull()
    const onVisible = () => document.visibilityState === 'visible' && pull()
    const onOnline = () => pull()
    const tick = setInterval(() => document.visibilityState === 'visible' && pull(), PULL_EVERY)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      clearInterval(tick)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [code]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── 家長在設定畫面用的動作 ──
  const createFamily = useCallback(async () => {
    const res = await apiCreate(stateRef.current)
    if (res.status !== 200) throw new Error(res.error || '建立失敗')
    pending.current = []
    setMeta({ code: res.code, etag: res.etag, dirty: false })
    markSynced()
    return res.code
  }, [markSynced, setMeta])

  const joinFamily = useCallback(async (familyCode) => {
    const res = await apiRead(familyCode)
    if (res.status === 404) throw new Error('找不到這個家庭代碼，請再確認一次。')
    if (res.status !== 200) throw new Error(res.error || '暫時連不上雲端，請稍後再試。')
    pending.current = []
    setMeta({ code: familyCode, etag: res.etag, dirty: false })
    replace(prepare(res.state))
    markSynced()
  }, [markSynced, prepare, replace, setMeta])

  const useLocalOnly = useCallback(() => {
    setMeta({ code: 'local', etag: null, dirty: false })
    setStatus('local')
  }, [setMeta])

  const leaveFamily = useCallback(() => {
    pending.current = []
    setMeta({ code: 'local', etag: null, dirty: false })
    setStatus('local')
  }, [setMeta])

  const syncNow = useCallback(async () => {
    await push()
    await pull()
  }, [pull, push])

  return {
    state,
    setState,
    cloud: { code, status, lastSynced, createFamily, joinFamily, useLocalOnly, leaveFamily, syncNow },
  }
}
