import assert from 'node:assert/strict'
import { createServer } from 'vite'

const local = new Map([['accessToken', 'legacy-access'], ['refreshToken', 'legacy-refresh']])
globalThis.localStorage = {
  getItem: key => local.get(key) ?? null,
  setItem: (key, value) => local.set(key, String(value)),
  removeItem: key => local.delete(key),
}
let idbDeletes = 0
globalThis.indexedDB = { deleteDatabase: name => { idbDeletes++; assert.equal(name, 'qbank-auth-transactional-v1') } }
const messages = []
class TestBroadcastChannel {
  constructor(name) { this.name = name }
  postMessage(message) { messages.push({ name: this.name, message }) }
  addEventListener() {}
  removeEventListener() {}
  close() {}
}
globalThis.BroadcastChannel = TestBroadcastChannel
Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true })

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
try {
  const { COOKIE_AUTH, TRANSACTIONAL_AUTH } = await server.ssrLoadModule('/src/config.js')
  assert.equal(COOKIE_AUTH, true)
  assert.equal(TRANSACTIONAL_AUTH, false)

  const { TokenLogin } = await server.ssrLoadModule('/src/auth/TokenLogin.js')
  const { AdminService } = await server.ssrLoadModule('/src/auth/AdminService.js')
  const { default: AdminRepository, REQUEST_STATUS } = await server.ssrLoadModule('/src/auth/AdminRepository.js')
  assert.equal(idbDeletes, 1, 'legacy IDB database is deleted without reading or importing its records')
  assert.equal(local.get('accessToken'), undefined)
  assert.equal(local.get('refreshToken'), undefined)

  const holder = new TokenLogin('in-memory-access', TokenLogin.COOKIE_SESSION)
  assert.equal(holder.getAccessTokenFromStorage(), 'in-memory-access')
  assert.equal(holder.getRefreshTokenFromStorage(), 'cookie-v1')
  assert.equal(local.get('accessToken'), undefined)
  assert.equal(local.get('refreshToken'), undefined)

  const claims = { sub: '7', client: 'WEB', session_id: 'cookie-test-session', token_type: 'ACCESS', exp: 4_102_444_800 }
  const accessToken = `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`
  const calls = []
  const adminIds = new Map()
  const service = new AdminService({
    getAPIClientNoHeaders: () => ({
      post: async (url, body, options) => {
        calls.push({ url, body, options })
        return { status: 200, data: { success: true, data: { adminId: 7, accessToken, cookieSession: true } } }
      },
    }),
    getAuthorization: () => ({ withCredentials: true }),
  }, {
    setAdminIdToLocalStorage: (key, value) => adminIds.set(key, value),
    removeAdminIdFromLocalStorage: () => adminIds.clear(),
  })
  const refreshed = await service.getDataToRenewTokens(new TokenLogin())
  assert.equal(refreshed, true)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/admin/auth/login/auto/refresh-token')
  assert.equal(calls[0].body, null)
  assert.equal(calls[0].options.withCredentials, true)
  assert.equal(calls[0].options.headers['X-Qbank-Session-Protocol'], 'cookie-v1')
  assert.match(calls[0].options.headers['Idempotency-Key'], /^[0-9a-f]{64}$/)
  assert.equal(Object.hasOwn(calls[0].options.headers, 'Authorization'), false)
  assert.equal(local.get('qbank.auth.refreshRequestId'), calls[0].options.headers['Idempotency-Key'])
  assert.equal(local.get('accessToken'), undefined)
  assert.equal(local.get('refreshToken'), undefined)

  const refreshHolder = new TokenLogin()
  assert.equal(refreshHolder.getAccessTokenFromStorage(), accessToken)
  assert.equal(refreshHolder.getRefreshTokenFromStorage(), 'cookie-v1')
  assert.equal(adminIds.size, 1)
  refreshHolder.removeAccessTokenAndRefreshTokenFromStorage()

  // No-Web-Locks refreshes share an idempotency key and recover pending rotations.
  local.delete('qbank.auth.refreshRequestId')
  let refreshAttempts = 0
  const noLockIds = []
  const noLockClient = {
    getAPIClientNoHeaders: () => ({ post: async (_url, _body, options) => {
      noLockIds.push(options.headers['Idempotency-Key'])
      refreshAttempts++
      if (refreshAttempts === 1) throw { response: { status: 503, headers: { 'retry-after': '1' } } }
      return { status: 200, data: { success: true, data: { adminId: 7, accessToken, cookieSession: true } } }
    } }),
    getAPIClientWithHeadersToken: () => ({ post: async () => ({ status: 200, data: { success: true, data: { adminId: 7 } } }) }),
    getAuthorization: () => ({ withCredentials: true }),
  }
  const noLockServiceA = new AdminService(noLockClient, {
    setAdminIdToLocalStorage() {}, removeAdminIdFromLocalStorage() {},
  })
  const noLockServiceB = new AdminService(noLockClient, {
    setAdminIdToLocalStorage() {}, removeAdminIdFromLocalStorage() {},
  })
  const originalSetTimeout = globalThis.setTimeout
  globalThis.setTimeout = callback => { callback(); return 0 }
  try {
    assert.deepEqual(await Promise.all([
      noLockServiceA.getDataToAutoLoginAccessToken(new TokenLogin()),
      noLockServiceB.getDataToAutoLoginAccessToken(new TokenLogin()),
    ]), [true, true])
    assert.ok(noLockIds.length >= 3)
    assert.equal(new Set(noLockIds).size, 1, 'peer tabs and retries share one replay key without Web Locks')
  } finally { globalThis.setTimeout = originalSetTimeout }

  let unguardedLoginCalls = 0
  const noLockRepository = new AdminRepository({
    postDataToLoginRequest: async () => { unguardedLoginCalls++; return { data: {} } },
  }, {}, { setAdminIdToLocalStorage() {} })
  assert.equal((await noLockRepository.getLoginResult(7, 'secret-password')).getStatus(), REQUEST_STATUS.EXCEPTION)
  assert.equal(unguardedLoginCalls, 0, 'cookie login fails closed without Web Locks')
  const { logout } = await server.ssrLoadModule('/src/auth/authStoreLegacy.js')
  assert.equal(await logout(), REQUEST_STATUS.EXCEPTION, 'cookie logout fails closed without Web Locks')

  const loginMessages = []
  const lockNames = []
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { locks: { request: async (name, callback) => { lockNames.push(name); return callback() } } },
  })
  const repository = new AdminRepository({
    postDataToLoginRequest: async account => {
      assert.equal(account.getAdminId(), '7')
      assert.equal(account.getPassword(), 'secret-password')
      return { data: { success: true, data: { adminId: 7, accessToken, cookieSession: true } } }
    },
  }, {}, { setAdminIdToLocalStorage: id => loginMessages.push(id) })
  const result = await repository.getLoginResult(7, 'secret-password')
  assert.equal(result.getStatus(), REQUEST_STATUS.OK)
  assert.ok(lockNames.includes('qbank-web-cookie-auth-mutation'))
  assert.equal(loginMessages[0], '7')
  assert.ok(messages.some(({ name, message }) => name === 'auth-sync' && message.type === 'SESSION_CHANGED'
    && message.session === JSON.stringify(['7', 'WEB', 'cookie-test-session'])))
  assert.ok(!JSON.stringify(messages).includes(accessToken), 'tab signals must never carry a JWT')

  const legacyResponseRepository = new AdminRepository({
    postDataToLoginRequest: async () => ({ data: { success: true, data: { adminId: 7, accessToken, refreshToken: 'legacy-refresh' } } }),
  }, {}, { setAdminIdToLocalStorage() { throw new Error('invalid legacy response must not be stored') } })
  assert.equal((await legacyResponseRepository.getLoginResult(7, 'secret-password')).getStatus(), REQUEST_STATUS.EXCEPTION,
    'cookie login must reject a JS-readable refresh JWT response')

  const authCalls = []
  const loginService = new AdminService({
    getAPIClientNoHeaders: () => ({ post: async (url, body, options) => { authCalls.push({ url, body, options }); return { status: 200, data: {} } } }),
    getAPIClientWithHeadersToken: () => ({ post: async (url, body, options) => { authCalls.push({ url, body, options }); return { status: 200, data: {} } } }),
    getAuthorization: () => ({ withCredentials: true }),
  }, {})
  await loginService.postDataToLoginRequest(new (await server.ssrLoadModule('/src/auth/AdminAccount.js')).AdminAccount(7, 'secret-password'))
  await loginService.postDataToLogoutRequest(new TokenLogin(accessToken, TokenLogin.COOKIE_SESSION))
  for (const call of authCalls) {
    assert.equal(call.options.withCredentials, true)
    assert.equal(call.options.headers['X-Qbank-Session-Protocol'], 'cookie-v1')
  }
  assert.equal(authCalls[0].url, '/admin/auth/login')
  assert.equal(authCalls[1].url, '/admin/auth/logout')
  assert.equal(authCalls[1].body.refreshToken, null)

  // A 503 replay response honors Retry-After and reuses one stable key.
  const oldTimer = globalThis.setTimeout
  globalThis.setTimeout = callback => { callback(); return 0 }
  try {
    const retryCalls = []
    const retryService = new AdminService({
      getAPIClientNoHeaders: () => ({ post: async (_url, _body, options) => {
        retryCalls.push(options.headers['Idempotency-Key'])
        throw { response: { status: 503, headers: { 'retry-after': '0' } } }
      } }),
    }, { removeAdminIdFromLocalStorage() {} })
    await assert.rejects(retryService.getDataToRenewTokens(new TokenLogin()), error => error.code === 'AUTH_REFRESH_UNCERTAIN')
    assert.equal(retryCalls.length, 3)
    assert.equal(new Set(retryCalls).size, 1)
  } finally { globalThis.setTimeout = oldTimer }

  // If neither shared storage nor Web Locks is available, fail closed before sending a rotating request.
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true })
  globalThis.localStorage = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() {} }
  const blockedCalls = []
  const blockedService = new AdminService({ getAPIClientNoHeaders: () => ({ post: async (...args) => blockedCalls.push(args) }) }, {})
  await assert.rejects(blockedService.getDataToRenewTokens(new TokenLogin()), /Shared storage or Web Locks/)
  assert.equal(blockedCalls.length, 0)

  console.log('Cookie auth contract: memory-only access, replay-safe no-lock refresh, fail-closed login/logout and tab signals passed')
} finally {
  await server.close()
}
