// Browser integration of the CURRENT Vue UI/auth modules with mocked HTTP.
// This does not run Spring/Redis or exercise the experimental IndexedDB store.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const mod = process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core'
const { chromium } = await import(mod)
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const base = process.env.SESSION_TEST_URL || 'http://127.0.0.1:5177/'
const jwt = (generation, type) => `x.${Buffer.from(JSON.stringify({ sub: '7', client: 'WEB', session_id: 'vue-test', jti: `${type}-${generation}`, token_type: type, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.signature`
const pair = n => ({ accessToken: jwt(n, 'ACCESS'), refreshToken: jwt(n, 'REFRESH') })

async function scenario(lost) {
  const context = await browser.newContext()
  const page = await context.newPage()
  let refreshCount = 0, logoutBody = null, probeTokens = []
  let releaseRefresh
  const bothProbes = new Promise(resolve => { releaseRefresh = resolve })
  const first = pair(1), next = pair(2)
  await context.route('**/api/web/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname
    const token = (req.headers().authorization || '').replace(/^Bearer\s+/i, '')
    let status = 200, data = {}
    if (path.endsWith('/admin/auth/login')) {
      const credentials = JSON.parse(req.postData())
      assert.equal(String(credentials.adminId), '7')
      data = { success: true, data: first }
    } else if (path.endsWith('/admin/auth/login/auto/access-token')) {
      if (![first.accessToken, next.accessToken].includes(token)) status = 401
      data = { data: { adminId: 7 } }
    } else if (path.endsWith('/admin/auth/login/auto/refresh-token')) {
      refreshCount++
      assert.equal(token, first.refreshToken)
      // Simulate a server that consumes the token but the response disappears.
      if (lost) return route.abort('failed')
      await bothProbes
      data = { data: next }
    } else if (path.endsWith('/admin/auth/logout')) {
      logoutBody = JSON.parse(req.postData())
      data = { status: 200 }
    } else if (path.endsWith('/admin/information/basic')) {
      data = { data: { adminId: 7, adminName: 'Test Admin', role: 'ADMIN' } }
    } else if (path.endsWith('/admin/information/detail')) {
      data = { data: { address: 'Test' } }
    } else if (path.endsWith('/test-probe')) {
      probeTokens.push(token)
      if (probeTokens.filter(value => value === first.accessToken).length >= 2) releaseRefresh()
      if (token === first.accessToken) status = 401
      data = { success: status === 200 }
    } else {
      // Unrelated dashboard endpoints are not part of this auth test.
      data = { success: true, data: [] }
    }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) })
  })
  try {
    await page.goto(`${base}#/login`)
    await page.locator('#login-admin-id').fill('7')
    await page.locator('#login-password').fill('password')
    await page.locator('.lsubmit').click()
    await page.waitForURL(url => !url.hash.startsWith('#/login'))
    let peer
    if (!lost) {
      peer = await context.newPage()
      await peer.goto(`${base}#/dash`)
      await peer.locator('#ab').waitFor()
      assert.equal(await peer.evaluate(async () => (await import('/src/auth/authStore.js')).auth.isAuthenticated), true)
    }
    const requestProbe = tab => tab.evaluate(async () => {
      const { default: Header } = await import('/src/auth/http.js')
      const { TokenLogin } = await import('/src/auth/TokenLogin.js')
      try { await new Header().getAuthorizedAPIClient(new TokenLogin()).get('/test-probe'); return 'ok' }
      catch (error) { return error.code || 'error' }
    })
    const [probe, peerProbe] = await Promise.all([requestProbe(page), ...(peer ? [requestProbe(peer)] : [])])
    assert.equal(refreshCount, 1)
    if (lost) {
      assert.equal(probe, 'AUTH_REFRESH_UNCERTAIN')
      await page.waitForURL(url => url.hash.startsWith('#/login'), { timeout: 8000 })
      const result = await page.evaluate(async () => {
        const { auth } = await import('/src/auth/authStore.js')
        return { authenticated: auth.isAuthenticated, reauthRequired: auth.reauthRequired, refresh: localStorage.getItem('refreshToken') }
      })
      assert.deepEqual(result, { authenticated: false, reauthRequired: true, refresh: first.refreshToken })
      assert.deepEqual(probeTokens, [first.accessToken])
    } else {
      assert.equal(probe, 'ok')
      assert.equal(peerProbe, 'ok')
      assert.equal(probeTokens.filter(token => token === first.accessToken).length, 2)
      assert.equal(probeTokens.filter(token => token === next.accessToken).length, 2)
      assert.deepEqual(await page.evaluate(() => ({ accessToken: localStorage.getItem('accessToken'), refreshToken: localStorage.getItem('refreshToken') })), next)
      await page.locator('#ab').click()
      await page.locator('#am .out').click()
      await page.waitForURL(url => url.hash.startsWith('#/login'))
      await peer.waitForURL(url => url.hash.startsWith('#/login'))
      assert.deepEqual(logoutBody, next)
      assert.deepEqual(await page.evaluate(() => [localStorage.getItem('accessToken'), localStorage.getItem('refreshToken')]), [null, null])
    }
  } finally { await context.close() }
}
try {
  await scenario(false)
  await scenario(true)
  console.log('Live Vue: UI login/logout, two-tab Web Locks refresh/retry, and lost refresh response passed with mocked HTTP')
} finally { await browser.close() }
