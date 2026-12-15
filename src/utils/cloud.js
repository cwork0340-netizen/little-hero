// App 這一端的雲端同步工具
//
// 本機記住三件事（存在 localStorage）：
//   code   家庭代碼；'local' 表示選了「只存在這台」
//   etag   目前手上這份資料是雲端的哪一版
//   dirty  有改過但還沒成功上傳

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

// 離線期間改的東西，回到線上時雲端又被別台改過：
// 以雲端為主，把這台「比較前面的進度」補進去（打勾、確認、新加的任務與日子）
const RANK = { todo: 0, pending: 1, approved: 2 }

export function mergeProgress(cloud, local) {
  const children = cloud.children.map((cloudChild) => {
    const localChild = local.children.find((c) => c.id === cloudChild.id)
    if (!localChild) return cloudChild
    const days = { ...cloudChild.days }
    for (const [date, localDay] of Object.entries(localChild.days || {})) {
      const cloudDay = days[date]
      if (!cloudDay) {
        days[date] = localDay
        continue
      }
      const tasks = cloudDay.tasks.map((task) => {
        const mine = localDay.tasks.find((t) => t.id === task.id)
        return mine && (RANK[mine.status] || 0) > (RANK[task.status] || 0) ? mine : task
      })
      for (const mine of localDay.tasks) {
        if (!tasks.some((t) => t.id === mine.id) && (mine.status !== 'todo' || mine.menuId)) tasks.push(mine)
      }
      const bonuses = [...(cloudDay.bonuses || [])]
      for (const mine of localDay.bonuses || []) {
        if (!bonuses.some((b) => b.id === mine.id)) bonuses.push(mine)
      }
      days[date] = { ...cloudDay, tasks, bonuses }
    }
    return { ...cloudChild, days }
  })
  return { ...cloud, children }
}
