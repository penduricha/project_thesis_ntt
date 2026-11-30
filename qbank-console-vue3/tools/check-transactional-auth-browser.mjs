// Real Chromium pages + intercepted fake HTTP, exercising the EXPERIMENTAL
// coordinator only. This does not exercise the production Vue app or Spring.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const mod = process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core'
const { chromium } = await import(mod)
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const context = await browser.newContext()
const pages = await Promise.all([context.newPage(), context.newPage()])
const name = `qbank-browser-http-${crypto.randomUUID()}`
const jwt = (session, jti, type) => `x.${Buffer.from(JSON.stringify({ sub: '7', client: 'WEB', session_id: session, jti, token_type: type })).toString('base64url')}.signature`
const pair = (session, n) => ({ adminId: '7', accessToken: jwt(session, n, 'ACCESS'), refreshToken: jwt(session, n, 'REFRESH') })
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
let gate = deferred(), started = deferred(), refreshes = 0
await context.route('**/mock-auth/**', async route => {
  const request = route.request()
  const action = new URL(request.url()).pathname.split('/').at(-1)
  let body
  if (action === 'login') {
    const session = JSON.parse(request.postData()).session
    body = { success: true, data: pair(session, 1) }
  } else if (action === 'refresh') {
    refreshes++; started.resolve(); await gate.promise
    body = pair('A', 2)
  } else if (action === 'logout') body = { success: true }
  else return route.abort()
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
})
const call = (page, method, ...args) => page.evaluate(({ method, args }) => window.testCoordinator[method](...args), { method, args })
const state = page => page.evaluate(() => window.testSessionStore.read())
try {
  await Promise.all(pages.map(async page => {
    await page.goto(process.env.SESSION_TEST_URL || 'http://127.0.0.1:5177/', { waitUntil: 'domcontentloaded' })
    await page.evaluate(async name => {
      Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined })
      const { TransactionalSessionStore } = await import('/src/auth/transactionalSessionStore.js')
      const { TransactionalAuthCoordinator } = await import('/src/auth/transactionalAuthCoordinator.js')
      const json = async (path, data, signal) => {
        const response = await fetch(`/mock-auth/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), signal })
        if (!response.ok) throw new Error('transport error')
        return response.json()
      }
      const transport = {
        login: (credentials, options) => json('login', credentials, options.signal),
        refresh: token => json('refresh', { token }),
        logout: async tokens => (await json('logout', tokens)).success === true,
      }
      window.testSessionStore = new TransactionalSessionStore({ name })
      window.testCoordinator = new TransactionalAuthCoordinator({ store: window.testSessionStore, transport, pollMs: 5 })
    }, name)
  }))
  const [a, b] = pages
  const login = await call(a, 'login', { adminId: '7', session: 'A' })
  const old = pair('A', 1).accessToken
  const first = call(a, 'refresh', login.identity, old)
  await started.promise
  const second = call(b, 'refresh', login.identity, old)
  gate.resolve()
  const results = await Promise.all([first, second])
  assert.equal(refreshes, 1, 'one fake HTTP refresh across two tabs')
  assert.ok(results.every(result => result.accessToken === pair('A', 2).accessToken && result.refreshToken === pair('A', 2).refreshToken))
  assert.equal(await call(b, 'logout', login.identity), true)
  assert.equal((await state(a)).session, null)
  console.log('Experimental coordinator: two browser tabs and fake HTTP login/refresh/logout passed')
} finally {
  gate.resolve()
  await browser.close()
}
