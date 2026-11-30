import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createServer } from 'vite'

const dom = new JSDOM('', { url: 'http://localhost:5173/' })
for (const key of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
}
globalThis.BroadcastChannel = undefined
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
const token = sid => `header.${Buffer.from(JSON.stringify({ sub: '7', client: 'WEB', session_id: sid })).toString('base64url')}.sig`
try {
  const { auth } = await server.ssrLoadModule('/src/auth/authStore.js')
  const { EnrollmentRepository } = await server.ssrLoadModule('/src/auth/EnrollmentRepository.js')
  const store = await server.ssrLoadModule('/src/store.js')
  const { S } = store
  const { retryOn401 } = await server.ssrLoadModule('/src/auth/SilentTokenRefresher.js')
  const { TokenLogin } = await server.ssrLoadModule('/src/auth/TokenLogin.js')
  auth.isAuthenticated = true; auth.isDemo = false; auth.adminId = 7
  localStorage.setItem('accessToken', token('A'))
  store.resetQuestionSession()
  const start = deferred()
  EnrollmentRepository.prototype.startEnrollment = () => start.promise
  const pendingStart = store.tfaOpen()
  localStorage.setItem('accessToken', token('B')) // same account, different session
  store.resetQuestionSession()
  start.resolve({ success: true, data: { secretKey: 'OLDSECRET', generation: 'old' } })
  await pendingStart
  assert.equal(S.tfaSec, '')
  assert.notEqual(S.dlg.kind, 'tfa')
  assert.equal(S.tfaBusy, false)

  localStorage.setItem('accessToken', token('A'))
  const status = deferred()
  EnrollmentRepository.prototype.getTwoFaStatus = () => status.promise
  const pendingStatus = store.loadTfaStatus()
  localStorage.setItem('accessToken', token('B'))
  status.resolve({ success: true, status: 'ENABLED' })
  await pendingStatus
  assert.equal(S.tfa.st, 'NOT_ENABLED')

  const count = S.users.length
  assert.equal(store.createUser({ id: '99', n: 'fake', cc: '', r: 'Giảng viên', subs: [] }).ok, false)
  assert.equal(S.users.length, count)
  assert.ok(store.saveRole(S.users[0].adminId, 'Giảng viên', []))
  const before = JSON.stringify(S.users)
  assert.equal(store.resetPassword(S.users[0].adminId).ok, false)
  assert.equal(store.removeUser(S.users[0].adminId).ok, false)
  assert.equal(JSON.stringify(S.users), before)
  store.openDialog('user-new'); assert.notEqual(S.dlg.kind, 'user-new')

  localStorage.setItem('accessToken', token('A'))
  const request = deferred(); let sends = 0
  const operation = retryOn401(() => { sends++; return request.promise }, new TokenLogin())
  localStorage.setItem('accessToken', token('B'))
  request.resolve({ status: 401 })
  await assert.rejects(operation, e => e.code === 'AUTH_SESSION_CHANGED')
  assert.equal(sends, 1, 'must not retry an A request using B credentials')
  console.log('2FA stale responses, account mock guard and cross-session 401 retry checks passed')
} finally {
  await server.close()
  dom.window.close()
}
