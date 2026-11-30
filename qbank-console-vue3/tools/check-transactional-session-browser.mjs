// Optional real-browser check of the EXPERIMENTAL coordinator, not end-to-end
// authentication. Run a Vite server first; set SESSION_TEST_URL and, if needed,
// PLAYWRIGHT_MODULE and CHROMIUM_PATH. Two actual pages share IndexedDB.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

const moduleName = process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core'
const { chromium } = await import(moduleName)
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
const base = process.env.SESSION_TEST_URL || 'http://127.0.0.1:5177/'
const context = await browser.newContext()
const pages = await Promise.all([context.newPage(), context.newPage()])
const name = `qbank-browser-test-${crypto.randomUUID()}`
const jwt = (session, jti, type) => `x.${Buffer.from(JSON.stringify({ sub: '7', client: 'WEB', session_id: session, jti, token_type: type })).toString('base64url')}.signature`
const pair = (session, jti) => ({ adminId: '7', accessToken: jwt(session, jti, 'ACCESS'), refreshToken: jwt(session, jti, 'REFRESH') })
const call = (page, method, ...args) => page.evaluate(({ method, args }) => window.testSessionStore[method](...args), { method, args })
try {
  await Promise.all(pages.map(async page => {
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.evaluate(async name => {
      // Verify the coordinator does not depend on Web Locks.
      Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined })
      const { TransactionalSessionStore } = await import('/src/auth/transactionalSessionStore.js')
      window.testSessionStore = new TransactionalSessionStore({ name })
    }, name)
  }))
  const [a, b] = pages
  await b.evaluate(() => {
    window.sessionChangeNotice = new Promise(resolve => window.testSessionStore.subscribe(resolve))
  })
  const login = async (page, session) => {
    const { revision } = await call(page, 'read')
    const id = await call(page, 'beginLogin', revision)
    assert.ok(id)
    assert.equal(await call(page, 'finishLogin', id, pair(session, 1)), true)
  }
  await login(a, 'A')
  assert.equal(await b.evaluate(() => Promise.race([
    window.sessionChangeNotice.then(() => true),
    new Promise(resolve => setTimeout(() => resolve(false), 2000)),
  ])), true, 'peer receives an advisory change notification')
  let state = await call(a, 'read')
  const identityA = state.session.identity
  const claims = await Promise.all([call(a, 'claimRefresh', identityA, state.revision), call(b, 'claimRefresh', identityA, state.revision)])
  assert.equal(claims.filter(Boolean).length, 1)
  assert.equal(await call(b, 'finishRefresh', claims.find(Boolean).id, pair('A', 2)), true)
  state = await call(a, 'read')
  assert.equal(state.session.accessToken, pair('A', 2).accessToken)
  assert.equal(state.session.refreshToken, pair('A', 2).refreshToken)

  const oldRefresh = await call(a, 'claimRefresh', identityA, state.revision)
  await login(b, 'B')
  assert.equal(await call(a, 'finishRefresh', oldRefresh.id, pair('A', 3)), false)
  state = await call(b, 'read')
  assert.equal(state.session.accessToken, pair('B', 1).accessToken)
  assert.equal(state.session.refreshToken, pair('B', 1).refreshToken)
  const oldLogout = await call(a, 'beginLogout', state.session.identity)
  await login(b, 'C')
  assert.equal(await call(a, 'finishLogout', oldLogout.id, true), false)
  state = await call(b, 'read')
  assert.equal(state.session.accessToken, pair('C', 1).accessToken)

  const pending = await call(a, 'claimRefresh', state.session.identity, state.revision)
  await a.close() // A dies after its refresh request may have reached the server.
  assert.equal(await call(b, 'claimRefresh', state.session.identity, (await call(b, 'read')).revision), null)
  assert.equal(await call(b, 'markRefreshUncertain', pending.id), true)
  assert.equal(await call(b, 'claimRefresh', state.session.identity, (await call(b, 'read')).revision), null)
  assert.equal((await call(b, 'read')).session.status, 'uncertain')
  console.log('Experimental coordinator: two real tabs, no Web Locks, interrupted refresh and stale writes passed')
} finally {
  await browser.close()
}
