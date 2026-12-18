import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createServer } from 'vite'
import { watch } from 'vue'

const dom = new JSDOM('', { url: 'http://localhost:5173/' })
for (const key of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'location']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
}
class FakeChannel {
  static instance
  constructor() { FakeChannel.instance = this; this.listeners = [] }
  addEventListener(_type, fn) { this.listeners.push(fn) }
  removeEventListener(_type, fn) { this.listeners = this.listeners.filter(x => x !== fn) }
  postMessage(data) { for (const fn of this.listeners) fn({ data }) }
}
globalThis.BroadcastChannel = FakeChannel
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
const token = (session, jti = '1') => `head.${Buffer.from(JSON.stringify({ sub: '7', client: 'WEB', session_id: session, jti })).toString('base64url')}.sig`
try {
  const { default: AdminRepository, REQUEST_STATUS } = await server.ssrLoadModule('/src/auth/AdminRepository.js')
  const { LoginService } = await server.ssrLoadModule('/src/auth/LoginService.js')
  const { AdminService } = await server.ssrLoadModule('/src/auth/AdminService.js')
  const { TokenLogin } = await server.ssrLoadModule('/src/auth/TokenLogin.js')
  const { sessionIdentity } = await server.ssrLoadModule('/src/auth/sessionIdentity.js')
  const { silentRefresher } = await server.ssrLoadModule('/src/auth/SilentTokenRefresher.js')
  const { auth, bootstrapAuth, logout, login } = await server.ssrLoadModule('/src/auth/authStore.js')
  const { S, resetQuestionSession } = await server.ssrLoadModule('/src/store.js')
  const stopWatch = watch(() => [auth.isAuthenticated, auth.adminId, auth.isDemo], () => resetQuestionSession(), { flush: 'sync' })
  const a = token('session-A'), aRotated = token('session-A', '2'), b = token('session-B')
  localStorage.setItem('accessToken', a); localStorage.setItem('refreshToken', a)
  LoginService.prototype.getStatusAutoLogin = async () => true
  AdminRepository.prototype.getAdminInformationBasicByAdminId = async () => ({ adminId: 7, adminName: 'A', role: 'ADMIN' })
  AdminRepository.prototype.getAdminInformationDetailByAdminId = async () => ({ name: 'A' })
  assert.equal(await bootstrapAuth(), true)
  assert.equal(auth.isAuthenticated, true)
  // An indeterminate 401 detaches this tab and offers re-login without
  // claiming server-side revocation or deleting another tab's credentials.
  const service = silentRefresher.adminService
  const oldRefresh = service.getDataToRenewTokens
  service.getDataToRenewTokens = async () => { const error = new Error('uncertain'); error.code = 'AUTH_REFRESH_UNCERTAIN'; throw error }
  await assert.rejects(silentRefresher.refreshNow(a, { throwOnUnavailable: true }), e => e.code === 'AUTH_REFRESH_UNCERTAIN')
  assert.equal(auth.isAuthenticated, false)
  assert.equal(auth.reauthRequired, true)
  assert.equal(localStorage.getItem('accessToken'), a)
  assert.equal(localStorage.getItem('refreshToken'), a)
  service.getDataToRenewTokens = oldRefresh
  const realLogin = AdminRepository.prototype.getLoginResult
  AdminRepository.prototype.getLoginResult = async () => ({ getStatus: () => REQUEST_STATUS.OK, getSessionIdentity: () => sessionIdentity(a) })
  assert.equal((await login(7, 'password')).getStatus(), REQUEST_STATUS.OK)
  assert.equal(auth.isAuthenticated, true)
  assert.equal(auth.reauthRequired, false)
  AdminRepository.prototype.getLoginResult = realLogin
  // Rotation within the same session must not log out the tab.
  localStorage.setItem('accessToken', aRotated)
  window.dispatchEvent(new dom.window.StorageEvent('storage', { key: 'accessToken', oldValue: a, newValue: aRotated }))
  assert.equal(auth.isAuthenticated, true)

  const autoRequest = deferred()
  let autoSaved = false
  const autoService = new AdminService({ getAPIClientWithHeadersToken: () => ({ post: () => autoRequest.promise }) }, {
    setAdminIdToLocalStorage: () => { autoSaved = true },
  })
  const oldAutoLogin = autoService.getDataToAutoLoginAccessToken(new TokenLogin(aRotated, a))
  localStorage.setItem('accessToken', b); localStorage.setItem('refreshToken', b)
  autoRequest.resolve({ status: 200, data: { data: { adminId: 7 } } })
  assert.equal(await oldAutoLogin, false)
  assert.equal(autoSaved, false, 'late auto-login cannot overwrite the new account id')
  localStorage.setItem('accessToken', aRotated); localStorage.setItem('refreshToken', a)

  let wrongLogoutCalls = 0
  AdminRepository.prototype.getResponseFromLogoutRequest = async () => { wrongLogoutCalls++; return REQUEST_STATUS.OK }
  localStorage.setItem('accessToken', b); localStorage.setItem('refreshToken', b)
  assert.equal(await logout(), REQUEST_STATUS.EXCEPTION)
  assert.equal(wrongLogoutCalls, 0, 'do not send B logout while this tab is bound to A')
  localStorage.setItem('accessToken', aRotated); localStorage.setItem('refreshToken', a)
  const pending = deferred()
  AdminRepository.prototype.getResponseFromLogoutRequest = () => pending.promise
  const oldLogout = logout()
  localStorage.setItem('accessToken', b); localStorage.setItem('refreshToken', b)
  window.dispatchEvent(new dom.window.StorageEvent('storage', { key: 'accessToken', oldValue: aRotated, newValue: b }))
  assert.equal(auth.isAuthenticated, false, 'cross-tab account/session change detaches the old tab')
  pending.resolve(REQUEST_STATUS.OK)
  assert.equal(await oldLogout, REQUEST_STATUS.EXCEPTION)
  assert.equal(localStorage.getItem('accessToken'), b, 'late logout must not erase new credentials')

  const attempt = deferred()
  let savedAdmin = false
  const repo = new AdminRepository({ postDataToLoginRequest: () => attempt.promise }, {}, {
    setAdminIdToLocalStorage: () => { savedAdmin = true },
  })
  const delayedLogin = repo.getLoginResult(7, 'password')
  localStorage.setItem('accessToken', a); localStorage.setItem('refreshToken', a)
  attempt.resolve({ data: { success: true, data: { accessToken: b, refreshToken: b } } })
  assert.equal((await delayedLogin).getStatus(), REQUEST_STATUS.EXCEPTION)
  assert.equal(localStorage.getItem('accessToken'), a)
  assert.equal(savedAdmin, false)

  // A timed-out/unmounted login must not save its late successful response,
  // even if the server/transport ignores AbortSignal.
  for (const otp of [null, '123456']) {
    const request = deferred()
    const controller = new AbortController()
    let writes = 0
    const cancelled = new AdminRepository({
      postDataToLoginRequest: () => request.promise,
      postDataToLoginTotpRequest: () => request.promise,
    }, {}, { setAdminIdToLocalStorage: () => { writes++ } })
    localStorage.clear()
    const loginResult = cancelled.getLoginResult(7, 'password', otp, { signal: controller.signal })
    controller.abort()
    request.resolve({ data: { success: true, data: { accessToken: a, refreshToken: a } } })
    assert.equal((await loginResult).getStatus(), REQUEST_STATUS.EXCEPTION)
    assert.equal(localStorage.getItem('accessToken'), null)
    assert.equal(writes, 0)
  }
  localStorage.setItem('accessToken', b); localStorage.setItem('refreshToken', b)

  AdminRepository.prototype.getLoginResult = async () => ({ getStatus: () => REQUEST_STATUS.OK, getSessionIdentity: () => sessionIdentity(localStorage.getItem('accessToken')) })
  await login(7, 'password')
  assert.equal(auth.isAuthenticated, true)
  S.tfaSec = 'PRIVATE-OLD-KEY'; S.tfaGeneration = 'old-generation'
  localStorage.setItem('accessToken', a); localStorage.setItem('refreshToken', a)
  await login(7, 'password') // Same user id, different session.
  assert.equal(S.tfaSec, '', 'same-account relogin clears 2FA secret')
  assert.equal(S.tfaGeneration, null)
  localStorage.setItem('accessToken', b); localStorage.setItem('refreshToken', b)
  await login(7, 'password')
  FakeChannel.instance.postMessage({ type: 'LOGOUT', session: sessionIdentity(a) })
  assert.equal(auth.isAuthenticated, true, 'late logout broadcast from A must not detach B')
  silentRefresher.onRefreshUncertain(sessionIdentity(a))
  assert.equal(auth.isAuthenticated, true, 'an old uncertain refresh must not detach B')
  assert.equal(localStorage.getItem('accessToken'), b)
  window.dispatchEvent(new dom.window.StorageEvent('storage', { key: 'accessToken', oldValue: a, newValue: null }))
  assert.equal(auth.isAuthenticated, true, 'stale storage events must compare current value')

  // Cancellation after token installation but before profile response clears
  // only that attempt's session and does not apply late profile data.
  const profile = deferred()
  AdminRepository.prototype.getAdminInformationBasicByAdminId = () => profile.promise
  const controller = new AbortController()
  const pendingProfile = login(7, 'password', null, { signal: controller.signal })
  await Promise.resolve()
  assert.equal(auth.isAuthenticated, true)
  controller.abort()
  assert.equal(localStorage.getItem('accessToken'), null)
  assert.equal(auth.isAuthenticated, false)
  profile.resolve({ adminId: 7, adminName: 'Old' })
  assert.equal((await pendingProfile).getStatus(), REQUEST_STATUS.EXCEPTION)
  assert.equal(auth.basic, null)

  // If a newer session replaced it while profile was in flight, cancellation
  // must never delete the replacement.
  localStorage.setItem('accessToken', a); localStorage.setItem('refreshToken', a)
  const profile2 = deferred()
  AdminRepository.prototype.getAdminInformationBasicByAdminId = () => profile2.promise
  const controller2 = new AbortController()
  const pendingProfile2 = login(7, 'password', null, { signal: controller2.signal })
  await Promise.resolve()
  localStorage.setItem('accessToken', b); localStorage.setItem('refreshToken', b)
  controller2.abort()
  assert.equal(localStorage.getItem('accessToken'), b)
  assert.equal(auth.isAuthenticated, false)
  profile2.resolve({ adminId: 7, adminName: 'Old' })
  assert.equal((await pendingProfile2).getStatus(), REQUEST_STATUS.EXCEPTION)

  console.log('Vue session transitions: refresh, logout, cross-tab replacement and cancelled login/profile passed')
  stopWatch()
  silentRefresher.stop()
} finally {
  await server.close()
  dom.window.close()
}
