import assert from 'node:assert/strict'
import { createServer } from 'vite'

globalThis.BroadcastChannel = undefined
const data = new Map()
globalThis.localStorage = {
  getItem: k => data.get(k) ?? null,
  setItem: (k, v) => data.set(k, String(v)),
  removeItem: k => data.delete(k),
}
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { AdminService } = await server.ssrLoadModule('/src/auth/AdminService.js')
const { TokenLogin } = await server.ssrLoadModule('/src/auth/TokenLogin.js')
function setup() {
  data.clear()
  data.set('accessToken', 'access-old')
  data.set('refreshToken', 'refresh-old')
  const token = new TokenLogin('access-old', 'refresh-old')
  let resolve, reject
  const request = new Promise((a, b) => { resolve = a; reject = b })
  const service = new AdminService({ getAPIClientWithHeadersToken: () => ({ post: () => request }) }, { removeAdminIdFromLocalStorage() {} })
  return { token, resolve, reject, run: () => service.getDataToRenewTokens(token) }
}
const success = { status: 200, data: { data: { accessToken: 'access-new', refreshToken: 'refresh-new' } } }
{
  const x = setup(); const pending = x.run(); data.clear(); x.resolve(success)
  await assert.rejects(pending, e => e.code === 'AUTH_SESSION_CHANGED')
  assert.equal(data.size, 0)
}
{
  const x = setup(); const pending = x.run(); data.set('refreshToken', 'other-tab'); x.reject({ response: { status: 401 } })
  await assert.rejects(pending, e => e.code === 'AUTH_REFRESH_UNCERTAIN')
  assert.equal(data.get('refreshToken'), 'other-tab')
}
{
  const x = setup(); const pending = x.run(); x.resolve({ status: 200, data: {} })
  await assert.rejects(pending, e => e.code === 'AUTH_REFRESH_UNCERTAIN')
  assert.equal(data.get('refreshToken'), 'refresh-old')
}
{
  const x = setup(); const pending = x.run(); x.reject({ response: { status: 503 } })
  await assert.rejects(pending, e => e.code === 'AUTH_REFRESH_UNCERTAIN')
  assert.equal(data.get('refreshToken'), 'refresh-old')
}
{
  const x = setup(); const pending = x.run(); x.reject({ response: { status: 401 } })
  await assert.rejects(pending, e => e.code === 'AUTH_REFRESH_UNCERTAIN')
  assert.equal(data.get('refreshToken'), 'refresh-old')
}
{
  const x = setup(); const pending = x.run(); x.resolve(success)
  assert.equal(await pending, true)
  assert.equal(data.get('refreshToken'), 'refresh-new')
}
{
  // The server may have rotated before a lost response. A subsequent 401
  // cannot prove that clearing the shared credentials is safe.
  const x = setup(); const first = x.run(); x.reject(new Error('response lost'))
  await assert.rejects(first, e => e.code === 'AUTH_REFRESH_UNCERTAIN')
  const service = new AdminService({ getAPIClientWithHeadersToken: () => ({
    post: () => Promise.reject({ response: { status: 401 } }),
  }) }, { removeAdminIdFromLocalStorage() {} })
  await assert.rejects(service.getDataToRenewTokens(x.token), e => e.code === 'AUTH_REFRESH_UNCERTAIN')
  assert.equal(data.get('refreshToken'), 'refresh-old')
}
const { silentRefresher } = await server.ssrLoadModule('/src/auth/SilentTokenRefresher.js')
Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true })
{
  const x = setup()
  silentRefresher.init({ tokenLogin: x.token, adminService: { getDataToRenewTokens: () => Promise.reject(new Error('offline')) } })
  const a = silentRefresher.refreshNow(null, { throwOnUnavailable: true })
  const b = silentRefresher.refreshNow()
  await assert.rejects(a, /offline/)
  assert.equal(await b, false)
}
{
  // A replacement session cannot inherit an older session's pending refresh.
  const jwt = id => `head.${Buffer.from(JSON.stringify({ sub: '7', client: 'WEB', session_id: id })).toString('base64url')}.sig`
  const a = jwt('A'), b = jwt('B')
  data.clear(); data.set('accessToken', a); data.set('refreshToken', a)
  const token = new TokenLogin(a, a)
  let resolveA, calls = 0
  const pendingA = new Promise(resolve => { resolveA = resolve })
  silentRefresher.init({ tokenLogin: token, adminService: {
    getDataToRenewTokens: () => ++calls === 1 ? pendingA : Promise.resolve(true),
  } })
  const oldFlight = silentRefresher.refreshNow(a, { throwOnUnavailable: true })
  data.set('accessToken', b); data.set('refreshToken', b)
  assert.equal(await silentRefresher.refreshNow(b, { throwOnUnavailable: true }), true)
  assert.equal(calls, 2, 'new session starts its own refresh')
  resolveA(true)
  await assert.rejects(oldFlight, e => e.code === 'AUTH_SESSION_CHANGED')
  assert.equal(data.get('accessToken'), b)
}
await server.close()
console.log('Refresh race, session isolation, malformed response, 401 and transient failures passed')
