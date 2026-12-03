// Real Chromium, actual Vue UI; HTTP below is a mock, not Spring/Redis/Moodle.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core')
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const ctx = await browser.newContext()
const page = await ctx.newPage()
const token = (id, kind) => `x.${Buffer.from(JSON.stringify({ sub: id, client: 'WEB', session_id: `session-${id}`, token_type: kind, exp: Math.floor(Date.now()/1000)+3600 })).toString('base64url')}.sig`
let loginIds = []
await ctx.route('**/api/web/**', async route => {
  const req = route.request(), path = new URL(req.url()).pathname
  const bearer = (req.headers().authorization || '').replace(/^Bearer\s+/i, '')
  let id = ''
  try { id = JSON.parse(Buffer.from(bearer.split('.')[1], 'base64url')).sub } catch {}
  let data = { success: true, data: [] }
  if (path.endsWith('/admin/auth/login')) {
    id = JSON.parse(req.postData()).adminId
    loginIds.push(id)
    data = { success: true, data: { accessToken: token(id, 'ACCESS'), refreshToken: token(id, 'REFRESH') } }
  } else if (path.endsWith('/admin/auth/login/auto/access-token')) data = { success: true, data: { adminId: Number(id) } }
  else if (path.endsWith('/admin/information/basic')) data = { data: { adminId: Number(id), adminName: `User ${id}`, role: id === '7' ? 'ADMIN' : 'LECTURER' } }
  else if (path.endsWith('/admin/information/detail')) data = { data: {} }
  else if (path.endsWith('/admin/auth/logout')) data = { status: 200 }
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) })
})
async function login(id) {
  if (!page.url().includes('#/login')) await page.goto((process.env.SESSION_TEST_URL || 'http://127.0.0.1:5177/') + '#/login')
  await page.locator('#login-admin-id').fill(id)
  await page.locator('#login-password').fill('password')
  await page.locator('.lsubmit').click()
  await page.waitForURL(url => !url.hash.startsWith('#/login'))
  await page.waitForFunction(() => document.querySelector('#ab'))
}
try {
  await login('7')
  await page.waitForFunction(async () => (await import('/src/auth/authStore.js')).auth.role === 'admin')
  await page.waitForFunction(async () => ['ready', 'error'].includes((await import('/src/store.js')).S.status))
  await page.evaluate(async () => {
    const { S, COURSES } = await import('/src/store.js')
    COURSES.splice(0, COURSES.length, { id: 'C', name: 'Course', topics: ['Topic'], topicIds: [1], subjectId: 1 })
    S.q = [{ id: 123, c: 0, tp: 0, text: 'A secret <img src=x onerror="window.__xss=1"> &', o: ['one','two','three','four'], a: 0, l: 0 }]
    S.dataMode = 'unavailable'; S.colab = true
    S.sel.add(123)
  })
  // The actual search view renders attacker-controlled question text and keyword.
  // Assert DOM structure as well as the execution marker, independent of CSP.
  await page.evaluate(() => { location.hash = '#/search' })
  await page.locator('#nl').fill('chứa secret')
  await page.locator('#nl-btn').click()
  await page.locator('#nlr tbody tr').waitFor()
  assert.match(await page.locator('#nlr tbody').innerText(), /<img src=x onerror=/)
  assert.equal(await page.locator('#nlr tbody img').count(), 0)
  assert.equal(await page.evaluate(() => window.__xss), undefined)
  await page.locator('#nl').fill('chứa <svg onload="window.__xss=2">')
  await page.locator('#nl-btn').click()
  await page.waitForFunction(() => document.querySelector('#nlr pre')?.textContent.includes('<svg'))
  assert.equal(await page.locator('#nlr svg').count(), 0)
  assert.equal(await page.evaluate(() => window.__xss), undefined)
  await page.evaluate(() => { location.hash = '#/moodle' })
  await page.locator('#xo').waitFor()
  // Navigation is not a session transition; manually supplied test data remains.
  await page.locator('.btn-grid4 button').nth(1).click()
  assert.match(await page.locator('#xo').innerText(), /A secret/)
  assert.match(await page.locator('#xo').innerText(), /&lt;img/)
  await page.locator('#x-fn').fill('private-A.xml')
  await page.locator('#ab').click(); await page.locator('#am .out').click()
  await page.waitForURL(url => url.hash.startsWith('#/login'))
  const large = '9007199254740993'
  await login(large)
  await page.waitForFunction(async () => (await import('/src/auth/authStore.js')).auth.role === 'gv')
  assert.deepEqual(loginIds, ['7', large])
  assert.equal(await page.evaluate(async () => (await (await import('/src/auth/transactionalRuntime.js')).sessionStore().read()).session.adminId), large)
  assert.equal(await page.evaluate(() => localStorage.getItem('accessToken')), null)
  await page.evaluate(() => { location.hash = '#/moodle' })
  await page.locator('#xo').waitFor()
  assert.equal(await page.locator('#x-fn').inputValue(), '')
  assert.ok(!(await page.locator('#xo').innerText()).includes('A secret'))
  assert.equal(await page.locator('#x-dl').isDisabled(), true)
  assert.equal(await page.locator('#xv').innerText(), '')
  const roles = await page.evaluate(async () => {
    const { S, previewRole, isUiAdmin } = await import('/src/store.js')
    S.role = 'admin'; previewRole('admin')
    return isUiAdmin()
  })
  assert.equal(roles, false, 'a lecturer cannot grant itself UI admin using preview state')
  await page.evaluate(() => { location.hash = '#/admin' })
  await page.waitForURL(url => url.hash === '#/dash')
  console.log('Chromium mock HTTP: A→B XML isolation, large ID and lecturer UI guard passed')
} finally { await ctx.close(); await browser.close() }
