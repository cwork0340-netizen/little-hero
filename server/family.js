// 家庭資料的雲端讀寫規則。
// 每個家庭一個 JSON 檔：families/<家庭代碼>.json
// store 是一個轉接器（正式環境用 Vercel Blob，測試時用記憶體），
// 這樣規則本身可以在本機測試。

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // 拿掉容易看錯的 I、L、O、0、1
export const CODE_RE = /^[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$/
const MAX_BYTES = 3 * 1024 * 1024

export function newCode() {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length])
  return `${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`
}

export function normalizeCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^(.{4})(.{4})$/, '$1-$2')
}

const pathOf = (code) => `families/${code}.json`

function checkState(state) {
  if (!state || typeof state !== 'object' || !Array.isArray(state.children)) return '資料格式不正確'
  if (JSON.stringify(state).length > MAX_BYTES) return '資料太大'
  return null
}

export async function createFamily(store, state) {
  const problem = checkState(state)
  if (problem) return { status: 400, error: problem }
  for (let i = 0; i < 5; i += 1) {
    const code = newCode()
    const existing = await store.read(pathOf(code))
    if (existing) continue
    const { etag } = await store.write(pathOf(code), JSON.stringify(state), { create: true })
    return { status: 200, code, etag }
  }
  return { status: 500, error: '無法產生家庭代碼' }
}

export async function readFamily(store, code, ifNoneMatch) {
  if (!CODE_RE.test(code)) return { status: 400, error: '家庭代碼格式不正確' }
  const result = await store.read(pathOf(code), { ifNoneMatch })
  if (!result) return { status: 404, error: '找不到這個家庭代碼' }
  if (result.notModified) return { status: 304, etag: result.etag }
  return { status: 200, state: JSON.parse(result.text), etag: result.etag }
}

// 只有在雲端版本還是 etag 那一版時才寫入；不是的話回傳最新版本讓 App 合併
export async function writeFamily(store, code, state, etag) {
  if (!CODE_RE.test(code)) return { status: 400, error: '家庭代碼格式不正確' }
  const problem = checkState(state)
  if (problem) return { status: 400, error: problem }
  if (!etag) return { status: 400, error: '缺少版本資訊' }
  const current = await store.read(pathOf(code))
  if (!current) return { status: 404, error: '找不到這個家庭代碼' }
  // 舊版 App 不認得新格式，寫進來會把帳本弄丟：擋下來，請它更新
  const stored = Number(JSON.parse(current.text)?.version || 0)
  if (Number(state.version || 0) < stored) return { status: 426, error: '這台的 App 是舊版，請完全關掉再打開' }
  try {
    const result = await store.write(pathOf(code), JSON.stringify(state), { ifMatch: etag })
    return { status: 200, etag: result.etag }
  } catch (error) {
    if (!error?.conflict) throw error
    const latest = await store.read(pathOf(code))
    return { status: 409, state: JSON.parse(latest.text), etag: latest.etag }
  }
}

// 正式環境：Vercel Blob（私有）
export async function blobStore() {
  const { get, put, BlobPreconditionFailedError } = await import('@vercel/blob')
  return {
    async read(pathname, { ifNoneMatch } = {}) {
      const result = await get(pathname, { access: 'private', useCache: false, ifNoneMatch: ifNoneMatch || undefined })
      if (!result) return null
      if (result.statusCode === 304) return { notModified: true, etag: result.blob.etag }
      const text = await new Response(result.stream).text()
      return { text, etag: result.blob.etag }
    },
    async write(pathname, body, { create, ifMatch } = {}) {
      try {
        const result = await put(pathname, body, {
          access: 'private',
          contentType: 'application/json',
          addRandomSuffix: false,
          allowOverwrite: !create,
          ifMatch: ifMatch || undefined,
          cacheControlMaxAge: 60,
        })
        return { etag: result.etag }
      } catch (error) {
        if (error instanceof BlobPreconditionFailedError) {
          const conflict = new Error('conflict')
          conflict.conflict = true
          throw conflict
        }
        throw error
      }
    },
  }
}

// 測試用：放在記憶體
export function memoryStore() {
  const files = new Map()
  let n = 0
  return {
    files,
    async read(pathname, { ifNoneMatch } = {}) {
      const file = files.get(pathname)
      if (!file) return null
      if (ifNoneMatch && ifNoneMatch === file.etag) return { notModified: true, etag: file.etag }
      return { ...file }
    },
    async write(pathname, text, { create, ifMatch } = {}) {
      const file = files.get(pathname)
      if (create && file) throw new Error('exists')
      if (ifMatch && (!file || file.etag !== ifMatch)) {
        const conflict = new Error('conflict')
        conflict.conflict = true
        throw conflict
      }
      n += 1
      const etag = `"e${n}"`
      files.set(pathname, { text, etag })
      return { etag }
    },
  }
}
