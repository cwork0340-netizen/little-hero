import { blobStore, createFamily, normalizeCode, readFamily, writeFamily } from './family.js'

export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

async function body(request) {
  try {
    return await request.json()
  } catch {
    return null
  }
}

async function guard(fn) {
  try {
    return await fn()
  } catch (error) {
    console.error(error)
    return json({ error: '雲端暫時無法連線' }, 503)
  }
}

// POST /api/family  { state } → 建立新家庭
export function handleCreate(request, getStore = blobStore) {
  return guard(async () => {
    const data = await body(request)
    const result = await createFamily(await getStore(), data?.state)
    return json(result, result.status)
  })
}

// GET /api/state?code=...&etag=...
export function handleRead(request, getStore = blobStore) {
  return guard(async () => {
    const url = new URL(request.url)
    const result = await readFamily(await getStore(), normalizeCode(url.searchParams.get('code')), url.searchParams.get('etag'))
    return json(result, result.status === 304 ? 200 : result.status)
  })
}

// PUT /api/state  { code, state, etag }
export function handleWrite(request, getStore = blobStore) {
  return guard(async () => {
    const data = await body(request)
    const result = await writeFamily(await getStore(), normalizeCode(data?.code), data?.state, data?.etag)
    return json(result, result.status === 409 ? 200 : result.status)
  })
}
