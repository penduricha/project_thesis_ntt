import assert from 'node:assert/strict'
import { createServer } from 'vite'
const storage = new Map()
globalThis.localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) }
globalThis.BroadcastChannel = undefined
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const token = (session, jti) => `x.${Buffer.from(JSON.stringify({ sub: '7', client: 'WEB', session_id: session, jti })).toString('base64url')}.sig`
const a = token('A', 1), a2 = token('A', 2), b = token('B', 1)
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
try {
  const { default: Header } = await server.ssrLoadModule('/src/auth/http.js')
  const { TokenLogin } = await server.ssrLoadModule('/src/auth/TokenLogin.js')
  const client = new Header().getAuthorizedAPIClient(new TokenLogin())
  let calls = 0
  const adapter = async config => { calls++; return { config, status: 200, statusText: 'OK', data: {}, headers: {} } }
  storage.set('accessToken', a)
  const pending = client.post('/test', { from: 'A' }, { adapter })
  storage.set('accessToken', b)
  await assert.rejects(pending, e => e.code === 'AUTH_SESSION_CHANGED')
  assert.equal(calls, 0, 'old request must not be sent under a new session')
  storage.set('accessToken', a)
  const rotated = client.get('/test', { adapter })
  storage.set('accessToken', a2)
  await rotated
  assert.equal(calls, 1, 'refresh rotation within the session remains allowed')
  const wait = deferred()
  const result = client.get('/test', { adapter: async config => { await wait.promise; return { config, status: 200, data: {}, headers: {} } } })
  await new Promise(resolve => setTimeout(resolve, 0))
  storage.set('accessToken', b)
  wait.resolve()
  await assert.rejects(result, e => e.code === 'AUTH_SESSION_CHANGED')
  storage.delete('accessToken')
  const noToken = client.get('/test', { adapter })
  storage.set('accessToken', b)
  await assert.rejects(noToken, e => e.code === 'AUTH_SESSION_CHANGED')
  assert.equal(calls, 1, 'unauthenticated request must not adopt a later session')

  // A's queued interceptor must not proactively rotate B's near-expiry token.
  const { silentRefresher } = await server.ssrLoadModule('/src/auth/SilentTokenRefresher.js')
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true })
  const due = session => `x.${Buffer.from(JSON.stringify({ sub: '7', client: 'WEB', session_id: session, exp: 1 })).toString('base64url')}.sig`
  let refreshes = 0
  const shared = new TokenLogin()
  silentRefresher.init({ tokenLogin: shared, adminService: { getDataToRenewTokens: async () => { refreshes++; return true } } })
  storage.set('accessToken', due('A')); storage.set('refreshToken', 'refresh-A')
  const stale = new Header().getAuthorizedAPIClient(shared).get('/test', { adapter })
  storage.set('accessToken', due('B')); storage.set('refreshToken', 'refresh-B')
  await assert.rejects(stale, e => e.code === 'AUTH_SESSION_CHANGED')
  assert.equal(refreshes, 0, 'stale request must not rotate replacement session')
  console.log('Axios request start, refresh rotation and stale response session checks passed')
} finally { await server.close() }
