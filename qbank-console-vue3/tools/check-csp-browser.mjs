// Built Vue SPA under an enforced candidate CSP; API responses are mocked.
// No NGINX TLS, Spring, Redis, WebSocket or Moodle integration is implied.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core')
const conf = readFileSync('../deploy/nginx/snippets/qbank-csp-enforce.conf.example', 'utf8')
const template = conf.match(/add_header\s+Content-Security-Policy\s+"([^"]+)"/)?.[1]
assert.ok(template)
const base = process.env.CSP_TEST_URL || 'http://127.0.0.1:5181/'
const websocketOrigin = new URL(base)
websocketOrigin.protocol = websocketOrigin.protocol === 'https:' ? 'wss:' : 'ws:'
// Substitute only the production placeholder with this same-origin test listener.
const policy = template.replace('wss://qbank.example.invalid', websocketOrigin.origin)
assert.ok(policy.includes(`connect-src 'self' ${websocketOrigin.origin}`))
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const context = await browser.newContext()
await context.addInitScript(() => { window.__violations = []; document.addEventListener('securitypolicyviolation', e => window.__violations.push({ directive: e.violatedDirective, blocked: e.blockedURI })) })
const page = await context.newPage()
const jwt = type => `x.${Buffer.from(JSON.stringify({ sub:'7', client:'WEB', session_id:'csp-test', token_type:type, exp:Math.floor(Date.now()/1000)+3600 })).toString('base64url')}.sig`
await context.route('**/*', async route => {
  const req = route.request(), url = new URL(req.url())
  if (req.isNavigationRequest() && url.origin === new URL(base).origin) {
    const response = await route.fetch()
    return route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': policy } })
  }
  if (url.pathname.startsWith('/api/web/')) {
    let status = 200
    let body = { success: true, data: [] }
    if (url.pathname.endsWith('/admin/auth/login/auto/refresh-token')) {
      status = 401; body = { success: false, message: 'No cookie session', data: {} }
    } else if (url.pathname.endsWith('/admin/auth/login')) {
      body = { success: true, data: { adminId: 7, accessToken:jwt('ACCESS'), cookieSession: true } }
    } else if (url.pathname.endsWith('/admin/auth/login/auto/access-token')) body = { success: true, data: { adminId: 7 } }
    else if (url.pathname.endsWith('/admin/information/basic')) body = { data: { adminId:7, adminName:'Test', role:'ADMIN' } }
    else if (url.pathname.endsWith('/admin/information/detail')) body = { data: {} }
    else if (url.pathname.endsWith('/admin/auth/logout')) body = { status:200 }
    return route.fulfill({ status, contentType:'application/json', body:JSON.stringify(body) })
  }
  return route.continue()
})
try {
  await page.goto(base + '#/login')
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'auto', 'hashed bootstrap theme script executed')
  await page.locator('#login-admin-id').fill('7')
  await page.locator('#login-password').fill('password')
  await page.locator('.lsubmit').click()
  await page.waitForURL(url => !url.hash.startsWith('#/login'))
  await page.locator('#ab').waitFor()
  await page.evaluate(() => { location.hash = '#/settings' })
  await page.locator('#theme-t').waitFor()
  await page.evaluate(() => { location.hash = '#/moodle' })
  await page.locator('#xo').waitFor()
  assert.equal(await page.evaluate(async () => (await document.fonts.load('400 16px "Be Vietnam Pro"')).length > 0), true)
  assert.match(await page.locator('body').evaluate(node => getComputedStyle(node).fontFamily), /Be Vietnam Pro/i)
  assert.equal(await page.evaluate(() => document.fonts.check('400 16px "Be Vietnam Pro"')), true)
  assert.deepEqual(await page.evaluate(() => window.__violations), [], 'normal navigation should not violate candidate CSP')
  await page.evaluate(() => {
    const script = document.createElement('script'); script.textContent = 'window.__unexpectedInlineExecution = true'; document.head.appendChild(script)
  })
  await page.waitForFunction(() => window.__violations.some(v => v.directive.startsWith('script-src')))
  assert.equal(await page.evaluate(() => !!window.__unexpectedInlineExecution), false)
  console.log('Chromium built Vue, enforced candidate CSP: mock login, routes, local font and blocked inline script passed')
} finally { await context.close(); await browser.close() }
