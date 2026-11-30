// Live opt-in Vue + mocked HTTP: account switch while 2FA/SSE is in flight,
// and an unavailable IndexedDB. No real Spring backend.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const modulePath = process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core'
const { chromium } = await import(modulePath)
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const base = process.env.SESSION_TEST_URL || 'http://127.0.0.1:5177/'
const jwt = (sid, type) => `x.${Buffer.from(JSON.stringify({ sub: '7', client: 'WEB', session_id: sid, token_type: type, jti: sid + type, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.sig`
const pair = sid => ({ accessToken: jwt(sid, 'ACCESS'), refreshToken: jwt(sid, 'REFRESH') })
const a = pair('A'), b = pair('B')
const gate = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
const wait = (promise, label) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(`Timed out: ${label}`)), 6000))])
try {
  {
    const context = await browser.newContext()
    await context.addInitScript(() => { window.BroadcastChannel = undefined })
    const page = await context.newPage()
    const enrollment = gate(), enrollmentStarted = gate(), stream = gate(), streamStarted = gate()
    let deletes = 0
    await context.route('**/api/web/**', async route => {
      const req = route.request(), path = new URL(req.url()).pathname
      let status = 200, data = { success: true, data: [] }
      if (path.endsWith('/auth/login')) {
        data = { success: true, data: JSON.parse(req.postData()).password === 'b' ? b : a }
      } else if (path.endsWith('/information/basic')) data = { data: { adminId: 7, adminName: 'Test' } }
      else if (path.endsWith('/information/detail')) data = { data: { address: 'Test' } }
      else if (path.endsWith('/2fa/enrollment') && req.method() === 'POST') {
        enrollmentStarted.resolve(); await enrollment.promise
        status = 201; data = { success: true, data: { secretKey: 'STALE_SECRET', generation: '3c9b881f-a727-4087-a5fb-d9a903276ffc' } }
      } else if (path.endsWith('/2fa/enrollment') && req.method() === 'DELETE') deletes++
      else if (path.endsWith('/2fa/events')) {
        streamStarted.resolve(); await stream.promise
        return route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'event: 2fa-status\ndata: {"status":"ENABLED"}\n\n' })
      }
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) })
    })
    try {
      await page.goto(`${base}#/login`)
      await page.locator('#login-admin-id').fill('7')
      await page.locator('#login-password').fill('a')
      await page.locator('.lsubmit').click()
      await page.waitForURL(url => !url.hash.startsWith('#/login'))
      const pendingEnrollment = page.evaluate(async () => { await (await import('/src/store.js')).tfaOpen(); return true }).catch(error => ({ error: String(error) }))
      await wait(enrollmentStarted.promise, 'enrollment request')
      const pendingStream = page.evaluate(async () => {
        const { EnrollmentService } = await import('/src/auth/EnrollmentService.js')
        const { currentIdentity } = await import('/src/auth/transactionalRuntime.js')
        const events = []
        try { await new EnrollmentService().readStatusStream(currentIdentity(), { onEvent: (...event) => events.push(event) }); return { events } }
        catch (error) { return { events, code: error.code } }
      }).catch(error => ({ events: [], code: String(error) }))
      await wait(streamStarted.promise, 'SSE request')
      // Another tab commits B without relying on notifications for authority.
      const peer = await context.newPage()
      await peer.goto(`${base}#/login`)
      const result = await peer.evaluate(async () => (await import('/src/auth/transactionalRuntime.js')).coordinatorForSession().login({ adminId: '7', password: 'b' }))
      assert.equal(result.success, true)
      enrollment.resolve(); stream.resolve()
      await pendingEnrollment
      const streamResult = await pendingStream
      assert.deepEqual(streamResult.events, [])
      assert.equal(streamResult.code, 'AUTH_SESSION_CHANGED')
      await page.waitForURL(url => url.hash.startsWith('#/login'))
      const state = await page.evaluate(async () => { const { S } = await import('/src/store.js'); const { sessionStore } = await import('/src/auth/transactionalRuntime.js'); return { secret: S.tfaSec, dialog: S.dlg.kind, session: (await sessionStore().read()).session } })
      assert.equal(state.secret, '')
      assert.notEqual(state.dialog, 'tfa')
      assert.equal(state.session.accessToken, b.accessToken)
      assert.equal(state.session.refreshToken, b.refreshToken)
      assert.equal(deletes, 0)
    } finally { enrollment.resolve(); stream.resolve(); await context.close() }
  }
  {
    const context = await browser.newContext()
    let loginRequests = 0
    await context.addInitScript(() => Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('blocked') } }))
    await context.route('**/api/web/**', async route => { loginRequests++; await route.abort() })
    try {
      const page = await context.newPage()
      await page.goto(`${base}#/login`)
      await page.locator('#login-admin-id').fill('7')
      await page.locator('#login-password').fill('a')
      await page.locator('.lsubmit').click()
      await page.locator('.lsubmit').waitFor({ state: 'visible' })
      assert.equal(await page.evaluate(async () => (await import('/src/auth/authStore.js')).auth.isAuthenticated), false)
      assert.equal(loginRequests, 0, 'storage failure must fail before sending credentials')
    } finally { await context.close() }
  }
  console.log('Opt-in live Vue: stale 2FA/SSE account switch and blocked IndexedDB fail-closed passed with mocked HTTP')
} finally { await browser.close() }
