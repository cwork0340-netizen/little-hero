import { handleRead, handleWrite } from '../server/http.js'

export function GET(request) {
  return handleRead(request)
}

export function PUT(request) {
  return handleWrite(request)
}
