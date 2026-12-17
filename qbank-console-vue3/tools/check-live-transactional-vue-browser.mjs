// Opt-in transactional Vue UI + IndexedDB + mocked HTTP (NOT Spring/Redis).
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const modulePath = process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core'
const { chromium } = await import(modulePath)
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const base = process.env.SESSION_TEST_URL || 'http://127.0.0.1:5177/'
const jwt = (n, type) => `x.${Buffer.from(JSON.stringify({ sub: '7', client: 'WEB', session_id: 'test-session', jti: `${type}-${n}`, token_type: type, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.signature`
const pair = n => ({ accessToken: jwt(n, 'ACCESS'), refreshToken: jwt(n, 'REFRESH') })
const first = pair(1), next = pair(2), generation = '3c9b881f-a727-4087-a5fb-d9a903276ffc'
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { resolve, promise } }
async function scenario(lost) {
  const context = await browser.newContext()
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true })
    localStorage.setItem('accessToken', 'legacy-untrusted-access')
    localStorage.setItem('refreshToken', 'legacy-untrusted-refresh')
    const get = Storage.prototype.getItem, set = Storage.prototype.setItem, remove = Storage.prototype.removeItem
    window.legacyAccesses = 0
    const observe = key => { if (key === 'accessToken' || key === 'refreshToken') window.legacyAccesses++ }
    Storage.prototype.getItem = function (key) { observe(key); return get.call(this, key) }
    Storage.prototype.setItem = function (key, value) { observe(key); return set.call(this, key, value) }
    Storage.prototype.removeItem = function (key) { observe(key); return remove.call(this, key) }
  })
  const page = await context.newPage()
  const both = deferred(), pagehide = deferred()
  let refreshes = 0, probeTokens = [], logoutBody = null, deletes = [], wsTicketTokens = [], loginHeaders = []
  await context.route('**/api/web/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname
    const token = (req.headers().authorization || '').replace(/^Bearer\s+/i, '')
    let status = 200, data = {}
    if (path.endsWith('/admin/auth/login')) {
      const protocol = req.headers()['x-qbank-session-protocol']
      loginHeaders.push(protocol ?? null)
      if (protocol !== 'idb-v1') { status = 426; data = { success: false, code: 'WEB_CLIENT_UPGRADE_REQUIRED' } }
      else data = { success: true, data: first }
    } else if (path.endsWith('/admin/auth/login/auto/access-token')) {
      if (![first.accessToken, next.accessToken].includes(token)) { status = 401; data = { success: false } }
      else data = { success: true, data: { adminId: 7 } }
    } else if (path.endsWith('/admin/auth/login/auto/refresh-token')) {
      refreshes++
      assert.equal(token, first.refreshToken)
      if (lost) return route.abort('failed')
      await both.promise
      data = { success: true, data: next }
    } else if (path.endsWith('/admin/auth/logout')) {
      logoutBody = JSON.parse(req.postData())
      data = { status: 200 }
    } else if (path.endsWith('/admin/information/basic')) {
      data = { data: { adminId: 7, adminName: 'Test Admin', role: 'ADMIN' } }
    } else if (path.endsWith('/admin/information/detail')) {
      data = { data: { address: 'Test' } }
    } else if (path.endsWith('/test-probe')) {
      probeTokens.push(token)
      if (probeTokens.filter(t => t === first.accessToken).length === 2) both.resolve()
      if (token === first.accessToken) {
        if (!lost) await both.promise
        status = 401
      }
      data = { success: status === 200 }
    } else if (path.endsWith('/admin/2fa/enrollment') && req.method() === 'POST') {
      assert.equal(token, next.accessToken)
      status = 201; data = { success: true, data: { secretKey: 'TESTSECRET', generation, periodSeconds: 30, expiresInSeconds: 300 } }
    } else if (path.endsWith('/admin/2fa/enrollment') && req.method() === 'DELETE') {
      deletes.push({ token, generation: new URL(req.url()).searchParams.get('generation') })
      pagehide.resolve()
      data = { success: true, data: { deleted: true } }
    } else if (path.endsWith('/admin/2fa/events/ws-ticket')) {
      wsTicketTokens.push(token)
      data = { ticket: 'one-use-transactional-ticket', expiresInSec: 30 }
    } else if (path.endsWith('/admin/2fa/status')) {
      data = { success: true, data: { totpEnabled: false, pending: false } }
    } else data = { success: true, data: [] }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) })
  })
  try {
    await page.goto(`${base}#/login`)
    assert.equal(await page.evaluate(async () => (await import('/src/config.js')).TRANSACTIONAL_AUTH), true)
    assert.equal(await page.evaluate(async () => (await import('/src/auth/authStore.js')).auth.isAuthenticated), false, 'legacy keys must not be imported')
    // Emulate the opt-in server gate; the actual Java controller is covered
    // separately and this browser scenario is still a mocked backend.
    const rejected = await page.evaluate(async () => {
      const login = await fetch('/api/web/admin/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ adminId: 7, password: 'legacy' }) })
      const token = await fetch('/api/web/admin/auth/login/auto/access-token', { method: 'POST', headers: { Authorization: 'Bearer legacy-untrusted-access' } })
      return [login.status, token.status]
    })
    assert.deepEqual(rejected, [426, 401])
    await page.locator('#login-admin-id').fill('7')
    await page.locator('#login-password').fill('password')
    await page.locator('.lsubmit').click()
    await page.waitForURL(url => !url.hash.startsWith('#/login'))
    assert.deepEqual(loginHeaders, [null, 'idb-v1'])
    // A second live tab shares IDB; no Web Locks or localStorage token authority.
    let peer
    if (!lost) {
      // Bootstrap validation first uses the initial access token.
      peer = await context.newPage()
      // No refresh expected at bootstrap: intercept validates either generation.
      await peer.goto(`${base}#/dash`)
      await peer.locator('#ab').waitFor()
    }
    const probe = tab => tab.evaluate(async () => {
      const { default: Header } = await import('/src/auth/http.js')
      try { await new Header().getAuthorizedAPIClient().get('/test-probe'); return 'ok' }
      catch (error) { return error.code || 'error' }
    })
    const results = await Promise.all([probe(page), ...(peer ? [probe(peer)] : [])])
    assert.equal(refreshes, 1)
    if (lost) {
      assert.equal(results[0], 'AUTH_REFRESH_UNCERTAIN')
      await page.waitForURL(url => url.hash.startsWith('#/login'), { timeout: 8000 })
      const state = await page.evaluate(async () => (await import('/src/auth/transactionalRuntime.js')).sessionStore().read())
      assert.equal(state.session.status, 'uncertain')
      assert.equal(state.session.refreshToken, first.refreshToken)
    } else {
      assert.deepEqual(results, ['ok', 'ok'])
      assert.equal(probeTokens.filter(t => t === first.accessToken).length, 2)
      assert.equal(probeTokens.filter(t => t === next.accessToken).length, 2)
      const state = await page.evaluate(async () => (await import('/src/auth/transactionalRuntime.js')).sessionStore().read())
      assert.equal(state.session.accessToken, next.accessToken)
      assert.equal(state.session.refreshToken, next.refreshToken)
      assert.equal(await page.evaluate(() => window.legacyAccesses), 0, 'active transactional path must not read or write legacy token keys')
      const wsTicket = await page.evaluate(async () => {
        const { EnrollmentService } = await import('/src/auth/EnrollmentService.js')
        const { currentIdentity } = await import('/src/auth/transactionalRuntime.js')
        const response = await new EnrollmentService().postDataToIssueTwoFaWsTicket(currentIdentity())
        return { status: response?.status, ticket: response?.data?.ticket }
      })
      assert.deepEqual(wsTicket, { status: 200, ticket: 'one-use-transactional-ticket' })
      assert.deepEqual(wsTicketTokens, [next.accessToken], 'ticket issuance must use the current IDB access token')
      await page.evaluate(async () => (await import('/src/store.js')).tfaOpen())
      await page.locator('.tfa-key').waitFor({ timeout: 5000 })
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
      await Promise.race([pagehide.promise, new Promise((_, reject) => setTimeout(() => reject(new Error('pagehide cleanup did not run')), 5000))])
      assert.deepEqual(deletes, [{ token: next.accessToken, generation }])
      await page.locator('#bsm .modal-footer .btn').first().click()
      await page.locator('#ab').click()
      await page.locator('#am .out').click()
      await page.waitForURL(url => url.hash.startsWith('#/login'))
      await peer.waitForURL(url => url.hash.startsWith('#/login'))
      assert.deepEqual(logoutBody, next)
      assert.equal(await page.evaluate(async () => (await (await import('/src/auth/transactionalRuntime.js')).sessionStore().read()).session), null)
      assert.equal(await page.evaluate(() => window.legacyAccesses), 0, '2FA, pagehide and logout must not touch legacy token keys')
    }
  } finally { both.resolve(); await context.close() }
}
try {
  await scenario(false)
  await scenario(true)
  console.log('Opt-in live Vue: IDB login, no-Web-Locks refresh, WebSocket ticket auth, 2FA pagehide, logout and lost response passed with mocked HTTP')
} finally { await browser.close() }
