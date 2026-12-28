import assert from 'node:assert/strict'
import { createServer } from 'vite'

const values = new Map([['accessToken', 'legacy-access'], ['refreshToken', 'legacy-refresh']])
globalThis.localStorage = {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, String(value)),
  removeItem: key => values.delete(key),
}
globalThis.sessionStorage = {
  getItem: key => values.get(`session:${key}`) ?? null,
  setItem: (key, value) => values.set(`session:${key}`, String(value)),
  removeItem: key => values.delete(`session:${key}`),
}
const locks = []
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { locks: { request: async (name, callback) => { locks.push(name); return callback() } } },
})
const messages = []
class TestBroadcastChannel {
  constructor(name) { this.name = name }
  postMessage(message) { messages.push({ name: this.name, message }) }
  addEventListener() {}
  removeEventListener() {}
  close() {}
}
globalThis.BroadcastChannel = TestBroadcastChannel

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
try {
  const { TokenLogin } = await server.ssrLoadModule('/src/model/TokenLogin.js')
  const { AdminService } = await server.ssrLoadModule('/src/services/spring/AdminService.js')
  const { default: AdminRepository, REQUEST_STATUS } = await server.ssrLoadModule('/src/repository/AdminRepository.js')
  const { AdminAccount } = await server.ssrLoadModule('/src/model/AdminAccount.js')

  assert.equal(values.get('accessToken'), undefined)
  assert.equal(values.get('refreshToken'), undefined)
  const claims = { sub: '7', client: 'WEB', session_id: 'fe-cookie-test', token_type: 'ACCESS', exp: 4_102_444_800 }
  const accessToken = `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`
  const adminStorage = {
    setAdminIdToLocalStorage: id => values.set('adminIdLocalStorage', String(id)),
    removeAdminIdFromLocalStorage: () => values.delete('adminIdLocalStorage'),
  }

  const requestCalls = []
  const spring = {
    getAPIClientNoHeaders: () => ({ post: async (url, body, options) => {
      requestCalls.push({ url, body, options })
      if (url.endsWith('/auto/refresh-token')) {
        return { status: 200, data: { data: { adminId: 7, accessToken, cookieSession: true } } }
      }
      return { status: 200, data: { status: 200 } }
    } }),
    getAPIClientWithHeadersToken: () => ({ post: async url => ({ status: 200, data: { success: true, data: { adminId: 7 } }, url }) }),
    getAuthorization: () => ({ withCredentials: true }),
  }
  const adminService = new AdminService(spring, adminStorage)
  const loginRepo = new AdminRepository({
    postDataToLoginRequest: async account => {
      assert.equal(account.getAdminId(), 7)
      assert.equal(account.getPassword(), 'secret-password')
      return { data: { success: true, data: { adminId: 7, accessToken, cookieSession: true } } }
    },
  }, {}, adminStorage)
  const result = await loginRepo.getLoginResult(7, 'secret-password')
  assert.equal(result.getStatus(), REQUEST_STATUS.OK)
  assert.equal(values.get('adminIdLocalStorage'), '7')
  assert.equal(new TokenLogin().getAccessTokenFromStorage(), accessToken)
  assert.equal(new TokenLogin().getRefreshTokenFromStorage(), 'cookie-v1')
  assert.ok(locks.includes('qbank-web-cookie-auth-mutation'), 'login must serialize with cookie refresh/logout')
  assert.equal(values.get('accessToken'), undefined)
  assert.equal(values.get('refreshToken'), undefined)
  assert.ok(messages.some(({ name, message }) => name === 'auth-sync' && message.type === 'SESSION_CHANGED'))
  assert.ok(!JSON.stringify(messages).includes(accessToken), 'cross-tab messages must not contain a JWT')

  const refreshLogin = new TokenLogin()
  const refresh = await adminService.getDataToRenewTokens(refreshLogin)
  assert.equal(refresh, true)
  const refreshRequest = requestCalls.at(-1)
  assert.equal(refreshRequest.url, '/admin/auth/login/auto/refresh-token')
  assert.equal(refreshRequest.body, null)
  assert.equal(refreshRequest.options.withCredentials, true)
  assert.equal(refreshRequest.options.headers['X-Qbank-Session-Protocol'], 'cookie-v1')
  assert.match(refreshRequest.options.headers['Idempotency-Key'], /^[0-9a-f]{64}$/)
  assert.equal(Object.hasOwn(refreshRequest.options.headers, 'Authorization'), false)
  assert.equal(refreshLogin.getAccessTokenFromStorage(), accessToken)
  assert.equal(refreshLogin.getRefreshTokenFromStorage(), 'cookie-v1')
  assert.equal(values.get('accessToken'), undefined)
  assert.equal(values.get('refreshToken'), undefined)

  await adminService.postDataToLoginRequest(new AdminAccount(7, 'secret-password'))
  const loginRequest = requestCalls.at(-1)
  assert.equal(loginRequest.url, '/admin/auth/login')
  assert.equal(loginRequest.options.withCredentials, true)
  assert.equal(loginRequest.options.headers['X-Qbank-Session-Protocol'], 'cookie-v1')

  const logoutToken = new TokenLogin(accessToken, TokenLogin.COOKIE_SESSION)
  await adminService.postDataToLogoutRequest(logoutToken)
  const logoutRequest = requestCalls.at(-1)
  assert.equal(logoutRequest.url, '/admin/auth/logout')
  assert.equal(logoutRequest.options.withCredentials, true)
  assert.equal(logoutRequest.options.headers['X-Qbank-Session-Protocol'], 'cookie-v1')
  assert.equal(logoutRequest.body.refreshToken, null)
  const logoutRepo = new AdminRepository(adminService, {}, adminStorage)
  assert.equal(await logoutRepo.getResponseFromLogoutRequest(), REQUEST_STATUS.OK)
  assert.ok(locks.filter(name => name === 'qbank-web-cookie-auth-mutation').length >= 2,
    'login and logout must use the shared cookie-mutation lock')
  assert.ok(messages.some(({ message }) => message.type === 'LOGOUT'), 'confirmed logout notifies other tabs')
  assert.equal(values.has('adminIdLocalStorage'), false)
  assert.equal(new TokenLogin().getAccessTokenFromStorage(), null)

  new TokenLogin(accessToken, TokenLogin.COOKIE_SESSION)
  const storageFailureLogout = new AdminRepository({
    postDataToLogoutRequest: async token => {
      assert.equal(token.getAccessTokenFromStorage(), accessToken)
      return { data: { status: 200 } }
    },
  }, {}, { removeAdminIdFromLocalStorage() { throw new Error('storage denied') } })
  assert.equal(await storageFailureLogout.getResponseFromLogoutRequest(), REQUEST_STATUS.OK,
    'logout succeeds even if non-authoritative localStorage metadata cannot be cleared')
  assert.equal(new TokenLogin().getAccessTokenFromStorage(), null,
    'memory access token is cleared before best-effort localStorage cleanup')

  // Without Web Locks, refresh may proceed only because every tab shares one
  // stable replay key; login/logout are not replay-safe and must not be sent.
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} })
  let refreshAttempts = 0
  const noLockRequestIds = []
  const noLockService = () => new AdminService({
    getAPIClientNoHeaders: () => ({ post: async (_url, _body, options) => {
      noLockRequestIds.push(options.headers['Idempotency-Key'])
      refreshAttempts++
      if (refreshAttempts === 1) throw { response: { status: 503, headers: { 'retry-after': '1' } } }
      return { status: 200, data: { data: { adminId: 7, accessToken, cookieSession: true } } }
    } }),
    getAPIClientWithHeadersToken: () => ({ post: async () => ({ status: 200, data: { success: true, data: { adminId: 7 } } }) }),
    getAuthorization: () => ({ withCredentials: true }),
  }, adminStorage)
  const noLockA = noLockService()
  const noLockB = noLockService()
  const originalSetTimeout = globalThis.setTimeout
  globalThis.setTimeout = callback => { callback(); return 0 }
  try {
    const bootstrapped = await Promise.all([
      noLockA.getDataToAutoLoginAccessToken(new TokenLogin()),
      noLockB.getDataToAutoLoginAccessToken(new TokenLogin()),
    ])
    assert.deepEqual(bootstrapped, [true, true])
    assert.ok(noLockRequestIds.length >= 3, 'a pending refresh is retried')
    assert.equal(new Set(noLockRequestIds).size, 1, 'no-lock refresh retries and peer tabs reuse one key')
  } finally { globalThis.setTimeout = originalSetTimeout }

  let unguardedMutations = 0
  const noLockRepository = new AdminRepository({
    postDataToLoginRequest: async () => { unguardedMutations++; return { data: {} } },
    postDataToLogoutRequest: async () => { unguardedMutations++; return { data: { status: 200 } } },
  }, {}, adminStorage)
  assert.equal((await noLockRepository.getLoginResult(7, 'secret-password')).getStatus(), REQUEST_STATUS.EXCEPTION)
  assert.equal(await noLockRepository.getResponseFromLogoutRequest(), REQUEST_STATUS.EXCEPTION)
  assert.equal(unguardedMutations, 0, 'login/logout fail closed when Web Locks are unavailable')

  const blockedCalls = []
  globalThis.localStorage = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() {} }
  const blockedService = new AdminService({ getAPIClientNoHeaders: () => ({ post: async (...args) => blockedCalls.push(args) }) }, {})
  await assert.rejects(blockedService.getDataToRenewTokens(new TokenLogin()), /Shared storage or Web Locks/)
  assert.equal(blockedCalls.length, 0, 'refresh fails closed if neither shared storage nor Web Locks exists')

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { locks: { request: async (name, callback) => { locks.push(name); return callback() } } },
  })
  const legacyRepository = new AdminRepository({
    postDataToLoginRequest: async () => ({ data: { success: true, data: { adminId: 7, accessToken, refreshToken: 'legacy-refresh' } } }),
  }, {}, { setAdminIdToLocalStorage() { throw new Error('legacy response must not be installed') } })
  assert.equal((await legacyRepository.getLoginResult(7, 'secret-password')).getStatus(), REQUEST_STATUS.EXCEPTION,
    'login must reject any JS-readable refresh JWT response')

  console.log('Admin cookie auth contract: memory-only access, cookie headers, replay-safe no-lock refresh, fail-closed login/logout and tab signals passed')
} finally {
  await server.close()
}
