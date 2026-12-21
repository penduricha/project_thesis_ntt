// Canary-only demonstration with real Chromium and the Vue app. All HTTP is
// mocked: this is NOT a Spring/Redis rollout test and logs no token values.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core')
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const context = await browser.newContext()
const page = await context.newPage()
const base = process.env.SESSION_TEST_URL || 'http://127.0.0.1:5177/'
const jwt = (session, kind) => `x.${Buffer.from(JSON.stringify({ sub:'7', client:'WEB', session_id:session, token_type:kind, jti:session+kind, exp:Math.floor(Date.now()/1000)+3600 })).toString('base64url')}.fake`
const pair = sid => ({ accessToken:jwt(sid, 'ACCESS'), refreshToken:jwt(sid, 'REFRESH') })
const old = pair('legacy'), beforeGate = pair('before-gate'), afterGate = pair('after-gate')
let gate = false
await context.route('**/api/web/**', async route => {
  const req = route.request(), path = new URL(req.url()).pathname
  const bearer = (req.headers().authorization || '').replace(/^Bearer\s+/i, '')
  let status = 200, body = { success: true, data: [] }
  if (path.endsWith('/admin/auth/login')) {
    if (gate && req.headers()['x-qbank-session-protocol'] !== 'idb-v1') {
      status = 426; body = { success: false, code:'WEB_CLIENT_UPGRADE_REQUIRED' }
    } else body = { success:true, data: gate ? afterGate : beforeGate }
  } else if (path.endsWith('/admin/auth/login/auto/access-token')) {
    if (req.method() !== 'POST') { status = 405; body = { success:false, code:'METHOD_NOT_ALLOWED' } }
    else {
      const accepted = gate ? bearer === afterGate.accessToken : [old.accessToken, beforeGate.accessToken].includes(bearer)
      status = accepted ? 200 : 401; body = { success:accepted, data:accepted ? {adminId:7} : null }
    }
  } else if (path.endsWith('/admin/information/basic')) body = { data:{ adminId:7, adminName:'Test', role:'ADMIN' } }
  else if (path.endsWith('/admin/information/detail')) body = { data:{} }
  await route.fulfill({ status, contentType:'application/json', body:JSON.stringify(body) })
})
try {
  await page.goto(base + '#/login')
  await page.evaluate(pair => { localStorage.setItem('accessToken', pair.accessToken); localStorage.setItem('refreshToken', pair.refreshToken) }, old)
  // Current code does not automatically import or erase legacy credentials.
  await page.locator('#login-admin-id').fill('7')
  await page.locator('#login-password').fill('password')
  await page.locator('.lsubmit').click()
  await page.waitForURL(url => !url.hash.startsWith('#/login'))
  await page.locator('#ab').waitFor()
  const exposed = await page.evaluate(async canary => {
    // No application module or privileged browser API: ordinary same-origin JS.
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('qbank-auth-transactional-v1')
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error)
    })
    try {
      const session = await new Promise((resolve, reject) => {
        const req = db.transaction('state', 'readonly').objectStore('state').get('current')
        req.onsuccess = () => resolve(req.result?.session); req.onerror = () => reject(req.error)
      })
      return { accessReadable:session?.accessToken === canary.accessToken, refreshReadable:session?.refreshToken === canary.refreshToken }
    } finally { db.close() }
  }, beforeGate)
  assert.deepEqual(exposed, { accessReadable:true, refreshReadable:true }, 'same-origin JavaScript can read the IDB token pair')
  const legacyTab = await context.newPage()
  await legacyTab.goto(base + '#/login')
  const legacyCheck = () => legacyTab.evaluate(async () => (await fetch('/api/web/admin/auth/login/auto/access-token', { method:'POST', headers:{ Authorization:'Bearer ' + localStorage.getItem('accessToken') } })).status)
  assert.equal(await legacyCheck(), 200, 'mock gate off: stored legacy access token remains accepted via POST')
  const legacyGet = await legacyTab.evaluate(async () => (await fetch('/api/web/admin/auth/login/auto/access-token', { headers:{ Authorization:'Bearer ' + localStorage.getItem('accessToken') } })).status)
  assert.equal(legacyGet, 405, 'credential-bearing auto-login rejects GET')
  assert.equal(await page.evaluate(pair => localStorage.getItem('accessToken') === pair.accessToken && localStorage.getItem('refreshToken') === pair.refreshToken, old), true)
  gate = true
  assert.equal(await legacyCheck(), 401, 'mock gate on: old marker rejected')
  const oldLogin = await legacyTab.evaluate(async () => (await fetch('/api/web/admin/auth/login', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({adminId:'7', password:'x'}) })).status)
  assert.equal(oldLogin, 426)
  // Sessions issued before the gate, including new code, also require login again.
  const beforeStatus = await page.evaluate(async token => (await fetch('/api/web/admin/auth/login/auto/access-token', {method:'POST', headers:{Authorization:'Bearer ' + token}})).status, beforeGate.accessToken)
  assert.equal(beforeStatus, 401)
  const result = await page.evaluate(async () => (await import('/src/auth/transactionalRuntime.js')).coordinatorForSession().login({adminId:'7', password:'x'}))
  assert.equal(result.success, true)
  const afterStatus = await page.evaluate(async token => (await fetch('/api/web/admin/auth/login/auto/access-token', {method:'POST', headers:{Authorization:'Bearer ' + token}})).status, afterGate.accessToken)
  assert.equal(afterStatus, 200)
  console.log('Chromium + mock HTTP: JS-readable IDB confirmed; legacy gate-off/on and required re-login demonstrated')
} finally { await context.close(); await browser.close() }
