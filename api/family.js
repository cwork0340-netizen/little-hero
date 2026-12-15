import { handleCreate } from '../server/http.js'

export function POST(request) {
  return handleCreate(request)
}
