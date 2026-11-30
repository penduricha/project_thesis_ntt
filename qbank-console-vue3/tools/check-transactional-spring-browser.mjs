// Experimental IDB coordinator + the real Spring HTTP adapter in two Chromium
// tabs. Playwright intercepts HTTP: this is NOT Vue UI or Spring/Redis.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const mod = process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core'
const { chromium } = await import(mod)
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const context = await browser.newContext()
const pages = await Promise.all([context.newPage(), context.newPage()])
const name = `qbank-http-adapter-${crypto.randomUUID()}`
const jwt = (n, type) => `x.${Buffer.from(JSON.stringify({ sub: '7', client: 'WEB', session_id: 'session', jti: `${type}-${n}`, token_type: type })).toString('base64url')}.signature`
const pair = n => ({ accessToken: jwt(n, 'ACCESS'), refreshToken: jwt(n, 'REFRESH') })
const old = pair(1), fresh = pair(2)
let refreshes = 0, release, started
const gate = new Promise(resolve => { release = resolve })
const began = new Promise(resolve => { started = resolve })
let logoutBody
await context.route('**/api/web/admin/**', async route => {
  const request = route.request(), path = new URL(request.url()).pathname
  let response
  if (path.endsWith('/auth/login')) {
    assert.equal(request.headers()['x-qbank-session-protocol'], 'idb-v1')
    assert.deepEqual(JSON.parse(request.postData()), { adminId: '7', password: 'p' })
    response = { success: true, data: old }
  } else if (path.endsWith('/auth/login/auto/refresh-token')) {
    refreshes++
    assert.equal(request.headers().authorization, `Bearer ${old.refreshToken}`)
    started(); await gate
    response = { success: true, data: fresh }
  } else if (path.endsWith('/auth/logout')) {
    logoutBody = JSON.parse(request.postData())
    response = { status: 200 }
  } else return route.abort()
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(response) })
})
try {
  await Promise.all(pages.map(async page => {
    await page.goto(process.env.SESSION_TEST_URL || 'http://127.0.0.1:5177/', { waitUntil: 'domcontentloaded' })
    await page.evaluate(async name => {
      Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined })
      const { TransactionalSessionStore } = await import('/src/auth/transactionalSessionStore.js')
      const { TransactionalAuthCoordinator } = await import('/src/auth/transactionalAuthCoordinator.js')
      const { createTransactionalAuthTransport } = await import('/src/auth/transactionalAuthTransport.js')
      window.testSessionStore = new TransactionalSessionStore({ name })
      window.testCoordinator = new TransactionalAuthCoordinator({ store: window.testSessionStore, transport: createTransactionalAuthTransport(), pollMs: 5 })
    }, name)
  }))
  const call = (page, method, ...args) => page.evaluate(({ method, args }) => window.testCoordinator[method](...args), { method, args })
  const login = await call(pages[0], 'login', { adminId: '7', password: 'p' })
  const a = call(pages[0], 'refresh', login.identity, old.accessToken)
  await began
  const b = call(pages[1], 'refresh', login.identity, old.accessToken)
  release()
  const result = await Promise.all([a, b])
  assert.equal(refreshes, 1)
  assert.ok(result.every(session => session.accessToken === fresh.accessToken && session.refreshToken === fresh.refreshToken))
  assert.equal(await call(pages[1], 'logout', login.identity), true)
  assert.deepEqual(logoutBody, fresh)
  assert.equal(await pages[0].evaluate(async () => (await window.testSessionStore.read()).session), null)
  console.log('Experimental Spring adapter: two tabs, mocked HTTP, login/refresh/logout passed')
} finally { release(); await browser.close() }
