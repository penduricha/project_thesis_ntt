// IndexedDB is the sole token authority in the default QBank build.
import { reactive } from 'vue'
import { DEMO_MODE } from '../config.js'
import { REQUEST_STATUS } from './AdminRepository.js'
import { LoginResult } from './LoginResult.js'
import SpringConfigHeader from './http.js'
import { createTransactionalAuthTransport } from './transactionalAuthTransport.js'
import { sessionStore, coordinatorForSession, currentIdentity, bindSession, readSession, refreshSession, onSessionHint, startAutoRefresh, stopAutoRefresh } from './transactionalRuntime.js'
import { ME } from '../data/account.js'

const DEMO_KEY = 'qbank.demoSession'
export const auth = reactive({ isAuthenticated: false, isDemo: false, adminId: null, adminName: '', role: null, basic: null, detail: null, booted: false, reauthRequired: false })
let installed = false, loggingOutIdentity = null, loginSequence = 0
function detach() {
  stopAutoRefresh()
  bindSession(null)
  Object.assign(auth, { isAuthenticated: false, isDemo: false, adminId: null, adminName: '', role: null, basic: null, detail: null })
}
function detachAndNavigate(uncertain = false) {
  if (uncertain) auth.reauthRequired = true
  detach()
  if (location.hash !== '#/login') location.hash = '#/login'
}
function installSync() {
  if (installed) return
  const reconcile = () => {
    const expected = currentIdentity()
    if (!expected || auth.isDemo) return
    void sessionStore().read().then(state => {
      if (currentIdentity() !== expected) return
      // The initiating UI must not report logout before the server confirms it.
      if (loggingOutIdentity === expected && state.transition?.type === 'logout') return
      if (!state.session || state.session.identity !== expected || state.session.status !== 'active' ||
          (state.transition && state.transition.type !== 'refresh')) {
        detachAndNavigate(state.session?.status === 'uncertain' || state.transition?.type === 'logout')
      }
    }).catch(() => { if (currentIdentity() === expected) detachAndNavigate(true) })
  }
  onSessionHint(reconcile)
  // BroadcastChannel is optional and may drop messages. This only updates the
  // UI; every request still checks IndexedDB independently of these hints.
  if (typeof window !== 'undefined') {
    window.setInterval(reconcile, 2000)
    window.addEventListener('focus', reconcile)
  }
  installed = true
}
function demo() {
  bindSession(null)
  Object.assign(auth, { isDemo: true, isAuthenticated: true, adminId: ME.adminId, adminName: ME.name, role: 'admin',
    basic: { adminId: ME.adminId, adminName: ME.name, gender: ME.gender, dateOfBirthAdmin: ME.dob },
    detail: { address: ME.address, idCard: ME.idCard, faculty: ME.course.faculty, industry: ME.course.industry, major: ME.course.major,
      trainingSystem: ME.course.trainingSystem, typeOfTraining: ME.course.typeOfTraining, branch: ME.course.branch } })
}
function businessResult(body) {
  switch (body?.data?.code) {
    case 'TOTP_REQUIRED': return new LoginResult(REQUEST_STATUS.TOTP_REQUIRED)
    case 'TOTP_INVALID': return new LoginResult(REQUEST_STATUS.TOTP_INVALID)
    case 'LOCKED': return new LoginResult(REQUEST_STATUS.LOCKED, Number(body.data.retryAfterSeconds) || 0)
    default: return new LoginResult(REQUEST_STATUS.FAILED)
  }
}
export async function login(adminId, password, totpCode = null, { signal } = {}) {
  if (signal?.aborted) return new LoginResult(REQUEST_STATUS.EXCEPTION)
  if (DEMO_MODE) {
    if (!adminId || !password) return new LoginResult(REQUEST_STATUS.FAILED)
    localStorage.setItem(DEMO_KEY, '1'); demo(); return new LoginResult(REQUEST_STATUS.OK)
  }
  // Keep BIGINT identifiers as strings; Number() loses precision above 2^53.
  if (typeof adminId === 'number' && !Number.isSafeInteger(adminId)) return new LoginResult(REQUEST_STATUS.FAILED)
  const canonicalId = String(adminId).replace(/^0+/, '')
  if (!/^[1-9][0-9]{0,18}$/.test(canonicalId) || BigInt(canonicalId) > 9223372036854775807n) return new LoginResult(REQUEST_STATUS.FAILED)
  const sequence = ++loginSequence
  let installedIdentity = null
  try {
    installSync()
    const result = await coordinatorForSession().login({ adminId: canonicalId, password: String(password), totpCode }, { signal })
    if (!result.success) return businessResult(result.body)
    const expected = result.identity
    if (signal?.aborted || sequence !== loginSequence) {
      await coordinatorForSession().discardCancelledLogin(result.attemptId)
      return new LoginResult(REQUEST_STATUS.EXCEPTION)
    }
    try { await coordinatorForSession().active(expected) }
    catch (error) {
      if (signal?.aborted || sequence !== loginSequence) await coordinatorForSession().discardCancelledLogin(result.attemptId)
      throw error
    }
    if (signal?.aborted || sequence !== loginSequence) {
      await coordinatorForSession().discardCancelledLogin(result.attemptId)
      return new LoginResult(REQUEST_STATUS.EXCEPTION)
    }
    if (currentIdentity() && currentIdentity() !== expected) detach()
    bindSession(expected)
    installedIdentity = expected
    await readSession(expected)
    auth.reauthRequired = false
    Object.assign(auth, { isAuthenticated: true, isDemo: false, adminId: canonicalId })
    startAutoRefresh(expected, () => { if (currentIdentity() === expected) detachAndNavigate(true) })
    const cancel = () => {
      if (currentIdentity() === expected) detach()
      void coordinatorForSession().discardCancelledLogin(result.attemptId).catch(() => {})
    }
    signal?.addEventListener('abort', cancel, { once: true })
    try {
      if (signal?.aborted) cancel()
      await loadMe()
      await readSession(expected)
      if (signal?.aborted || currentIdentity() !== expected) return new LoginResult(REQUEST_STATUS.EXCEPTION)
      return new LoginResult(REQUEST_STATUS.OK, 0, expected)
    } finally { signal?.removeEventListener('abort', cancel) }
  } catch {
    if (installedIdentity && currentIdentity() === installedIdentity) detach()
    return new LoginResult(REQUEST_STATUS.EXCEPTION)
  }
}
export async function logout() {
  loginSequence++
  if (auth.isDemo) {
    try { localStorage.removeItem(DEMO_KEY) } catch { /* ignore */ }
    detach(); return REQUEST_STATUS.OK
  }
  const expected = currentIdentity()
  if (!expected) return REQUEST_STATUS.EXCEPTION
  loggingOutIdentity = expected
  stopAutoRefresh()
  try {
    await coordinatorForSession().logout(expected)
    if (currentIdentity() === expected) detach()
    return REQUEST_STATUS.OK
  } catch {
    if (currentIdentity() === expected) detachAndNavigate(true)
    return REQUEST_STATUS.EXCEPTION
  } finally {
    if (loggingOutIdentity === expected) loggingOutIdentity = null
  }
}
export async function loadMe() {
  if (auth.isDemo) return
  const expected = currentIdentity()
  if (!expected) return
  auth.role = null
  const client = new SpringConfigHeader().getAuthorizedAPIClient(expected)
  for (const part of ['basic', 'detail']) {
    try {
      const response = await client.get(`/admin/information/${part}`)
      await readSession(expected)
      if (currentIdentity() !== expected || !auth.isAuthenticated) return
      const value = response.data?.data
      if (!value) continue
      auth[part] = value
      if (part === 'basic') {
        // Keep the exact canonical ID from the JWT-correlated IDB record;
        // JSON numeric BIGINT values may already be rounded in JavaScript.
        auth.adminName = value.adminName ?? ''
        if (String(value.role).toUpperCase() === 'ADMIN') auth.role = 'admin'
        else if (String(value.role).toUpperCase() === 'LECTURER') auth.role = 'gv'
        else auth.role = null
      }
    } catch { /* network failure does not prove logout */ }
  }
}
export async function bootstrapAuth() {
  try {
    if (DEMO_MODE && localStorage.getItem(DEMO_KEY)) { demo(); return true }
    installSync()
    const state = await sessionStore().read()
    if (!state.session || state.session.status !== 'active' || (state.transition && state.transition.type !== 'refresh')) {
      if (state.session || state.transition) auth.reauthRequired = true
      return false
    }
    const expected = state.session.identity
    bindSession(expected)
    let session = await readSession(expected)
    const transport = createTransactionalAuthTransport()
    try {
      if (!await transport.validate(session.accessToken)) { detach(); return false }
    } catch (error) {
      if (error.response?.status !== 401) { detach(); return false }
      session = await refreshSession(expected, session.accessToken)
      if (!await transport.validate(session.accessToken)) { detach(); return false }
    }
    await readSession(expected)
    Object.assign(auth, { isAuthenticated: true, isDemo: false, adminId: session.adminId, reauthRequired: false })
    startAutoRefresh(expected, () => { if (currentIdentity() === expected) detachAndNavigate(true) })
    await loadMe()
    await readSession(expected)
    return currentIdentity() === expected && auth.isAuthenticated
  } catch {
    auth.reauthRequired = true
    detach()
    return false
  } finally { auth.booted = true }
}
