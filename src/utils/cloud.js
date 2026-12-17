// App 這一端的雲端同步工具
//
// 本機記住三件事（存在 localStorage）：
//   code   家庭代碼；'local' 表示選了「只存在這台」
//   etag   目前手上這份資料是雲端的哪一版
//   dirty  有改過但還沒成功上傳

import { unionBook } from './book.js'

const META_KEY = 'little-hero-cloud'

export function loadMeta() {
  try {
    return { code: null, etag: null, dirty: false, ...JSON.parse(localStorage.getItem(META_KEY) || '{}') }
  } catch {
    return { code: null, etag: null, dirty: false }
  }
}

export function saveMeta(meta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta))
  } catch {
    // 忽略
  }
}

async function call(url, options) {
  const res = await fetch(url, { cache: 'no-store', ...options })
  let data = null
  try {
    data = await res.json()
  } catch {
    data = null
  }
  if (!data) throw new Error('雲端沒有回應')
  return data
}

export function apiCreate(state) {
  return call('/api/family', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state }),
  })
}

export function apiRead(code, etag) {
  const q = new URLSearchParams({ code })
  if (etag) q.set('etag', etag)
  return call(`/api/state?${q}`)
}

export function apiWrite(code, state, etag) {
  return call('/api/state', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, state, etag }),
  })
}

export function formatCode(text) {
  const clean = String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean
}

// 把這台的資料併進雲端版本：
//   帳本：兩邊合起來（同一行只留一份），所以誰的動作都不會被蓋掉
//   設定與每天的任務清單：以雲端為主，雲端沒有的日子才用這台的
export function mergeProgress(cloud, local) {
  const children = cloud.children.map((cloudChild) => {
    const localChild = local.children.find((c) => c.id === cloudChild.id)
    if (!localChild) return cloudChild
    const days = { ...cloudChild.days }
    for (const [date, day] of Object.entries(localChild.days || {})) {
      if (!days[date]) days[date] = day
    }
    return { ...cloudChild, days }
  })
  return { ...cloud, children, book: unionBook(cloud.book || [], local.book || []) }
}
