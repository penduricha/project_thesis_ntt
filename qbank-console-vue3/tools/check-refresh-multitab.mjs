// Two independent client modules sharing storage, with a fake refresh server.
// No Web Locks and no real credentials/network. Test fail-closed reconciliation,
// not cross-process atomicity or an end-to-end backend refresh protocol.
import assert from 'node:assert/strict'
import { createServer } from 'vite'

globalThis.BroadcastChannel = undefined
Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true })
const data = new Map()
globalThis.localStorage = {
  getItem: key => data.get(key) ?? null,
  setItem: (key, value) => data.set(key, String(value)),
  removeItem: key => data.delete(key),
}
const jwt = (session, jti) => `head.${Buffer.from(JSON.stringify({ sub: '7', client: 'WEB', session_id: session, jti })).toString('base64url')}.sig`
const oldAccess = jwt('session-A', 'old'), newAccess = jwt('session-A', 'new'), other = jwt('session-B', 'new')
const servers = await Promise.all([1, 2].map(() => createServer({
  server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'silent',
})))
const modules = await Promise.all(servers.map(async server => ({
  ...(await server.ssrLoadModule('/src/auth/TokenLogin.js')),
  ...(await server.ssrLoadModule('/src/auth/AdminService.js')),
  ...(await server.ssrLoadModule('/src/auth/SilentTokenRefresher.js')),
})))
const defer = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
const tick = () => new Promise(resolve => setTimeout(resolve, 0))
function setup() {
  data.clear(); data.set('accessToken', oldAccess); data.set('refreshToken', 'test-refresh-old')
  const replies = [defer(), defer()]
  const calls = []
  const flights = modules.map(({ TokenLogin, AdminService, silentRefresher }, i) => {
    const token = new TokenLogin(oldAccess, 'test-refresh-old')
    const service = new AdminService({ getAPIClientWithHeadersToken: value => ({ post: () => {
      calls.push(value); return replies[i].promise
    } }) }, { removeAdminIdFromLocalStorage() {} })
    silentRefresher.init({ tokenLogin: token, adminService: service })
    return silentRefresher.refreshNow(oldAccess, { throwOnUnavailable: true })
  })
  assert.deepEqual(calls, ['test-refresh-old', 'test-refresh-old'])
  return { replies, flights }
}
const success = { status: 200, data: { data: { accessToken: newAccess, refreshToken: 'test-refresh-new' } } }
try {
  {
    const { replies, flights } = setup()
    replies[1].reject({ response: { status: 401 } }); await tick()
    assert.equal(data.get('refreshToken'), 'test-refresh-old', 'loser must not clear old tokens')
    replies[0].resolve(success)
    assert.deepEqual(await Promise.all(flights), [true, true])
    assert.equal(data.get('accessToken'), newAccess)
    assert.equal(data.get('refreshToken'), 'test-refresh-new')
  }
  {
    const { replies, flights } = setup()
    replies[0].resolve(success); assert.equal(await flights[0], true)
    replies[1].reject({ response: { status: 401 } }); assert.equal(await flights[1], true)
    assert.equal(data.get('refreshToken'), 'test-refresh-new')
  }
  {
    const { replies, flights } = setup()
    replies[1].reject({ response: { status: 401 } }); await tick()
    data.clear(); data.set('accessToken', other); data.set('refreshToken', 'other-refresh')
    replies[0].resolve(success)
    const results = await Promise.allSettled(flights)
    assert.ok(results.every(r => r.status === 'rejected' && r.reason.code === 'AUTH_SESSION_CHANGED'))
    assert.equal(data.get('accessToken'), other)
    assert.equal(data.get('refreshToken'), 'other-refresh')
  }
  {
    const { replies, flights } = setup()
    // A refused token, with no peer result, is indeterminate rather than a
    // reason to erase shared storage or retry an API under a different user.
    replies[0].reject({ response: { status: 401 } })
    replies[1].reject({ response: { status: 401 } })
    const results = await Promise.allSettled(flights)
    assert.ok(results.every(r => r.status === 'rejected' && r.reason.code === 'AUTH_REFRESH_UNCERTAIN'))
    assert.equal(data.get('refreshToken'), 'test-refresh-old')
  }
  console.log('No-Web-Locks multi-tab: delayed/success-first rotation, account switch and uncertain rejection passed')
} finally {
  await Promise.all(servers.map(server => server.close()))
}
