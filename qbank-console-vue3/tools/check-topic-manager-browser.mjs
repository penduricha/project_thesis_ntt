// Real Vue and Chromium with mocked HTTP; this does not test Spring or the database.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core')
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await ctx.newPage()
const base = process.env.SESSION_TEST_URL || 'http://127.0.0.1:5177/'
const token = kind => `x.${Buffer.from(JSON.stringify({ sub:'7', client:'WEB', session_id:'topic-test', token_type:kind, exp:Math.floor(Date.now()/1000)+3600 })).toString('base64url')}.sig`
const chapters = [{ topicId:10, subjectId:7, topicName:'Chương 1', sortOrder:0 }, { topicId:11, subjectId:7, topicName:'Chương 2', sortOrder:1 }]
let writes = [], uncertain = false
await ctx.route('**/api/web/**', async route => {
  const req = route.request(), path = new URL(req.url()).pathname
  let status = 200, data = {}
  if (path.endsWith('/admin/auth/login')) data = { success:true, data:{ accessToken:token('ACCESS'), refreshToken:token('REFRESH') } }
  else if (path.endsWith('/admin/auth/login/auto/access-token')) data = { success:true, data:{ adminId:7 } }
  else if (path.endsWith('/admin/information/basic')) data = { data:{ adminId:7, adminName:'Admin', role:'ADMIN' } }
  else if (path.endsWith('/admin/information/detail')) data = { data:{} }
  else if (path.endsWith('/admin/catalog/subjects')) data = [{ subjectId:7, subjectCode:'INT3304', subjectName:'Mạng máy tính', active:true }]
  else if (path.endsWith('/admin/catalog/subjects/7/topics/10') && req.method() === 'PUT') {
    const body = JSON.parse(req.postData()); writes.push(body)
    if (body.expectedName !== chapters[0].topicName) { status = 409; data = { code:'TOPIC_VERSION_CONFLICT' } }
    else {
      chapters[0].topicName = body.topicName
      if (uncertain) { status = 503; data = { code:'INTERNAL_ERROR' } } else data = chapters[0]
    }
  } else if (path.endsWith('/admin/catalog/subjects/7/topics')) data = chapters
  else if (path.endsWith('/admin/questions')) data = { content:[{ questionId:1, subjectId:7, topicId:10, stem:'Câu hỏi', options:['a','b','c','d'], correctLabel:'A', difficulty:2, validationStatus:'not_checked' }], totalPages:1 }
  else if (path.endsWith('/admin/dashboard/activity')) data = []
  else if (path.endsWith('/admin/dashboard/summary')) data = {}
  await route.fulfill({ status, contentType:'application/json', body:JSON.stringify(data) })
})
try {
  await page.goto(base + '#/login')
  await page.locator('#login-admin-id').fill('7'); await page.locator('#login-password').fill('password'); await page.locator('.lsubmit').click()
  await page.waitForURL(url => !url.hash.startsWith('#/login'))
  await page.waitForFunction(async () => (await import('/src/store.js')).S.status === 'ready')
  await page.evaluate(() => { location.hash = '#/course/0' })
  const manage = page.locator('.subtopic-bar button').last(); await manage.waitFor()
  assert.equal(await manage.evaluate(el => getComputedStyle(el).color), 'rgb(255, 255, 255)')
  await manage.click()
  const dlg = page.locator('[role=dialog]'), input = dlg.locator('#topic-edit-10')
  await dlg.waitFor(); assert.equal(await input.isDisabled(), true)
  await dlg.locator('.topic-row').first().getByRole('button', { name:'Sửa', exact:true }).click()
  assert.equal(await input.isEnabled(), true)
  await input.fill('Chương 2'); await dlg.getByRole('button', { name:'Lưu', exact:true }).click()
  assert.equal(writes.length, 0); assert.match(await dlg.locator('[role=alert]').innerText(), /đã tồn tại/)
  await input.fill('Chương mới'); await dlg.getByRole('button', { name:'Lưu', exact:true }).click()
  await dlg.getByRole('button', { name:'Sửa', exact:true }).first().waitFor()
  assert.equal(await input.isDisabled(), true); assert.equal(await input.inputValue(), 'Chương mới')
  assert.deepEqual(writes, [{topicName:'Chương mới', expectedName:'Chương 1'}])
  assert.equal(await dlg.isVisible(), true)
  assert.equal(await page.evaluate(async () => (await import('/src/store.js')).S.q[0].topicId), 10)
  uncertain = true
  await dlg.locator('.topic-row').first().getByRole('button', { name:'Sửa', exact:true }).click()
  await input.fill('Chương sau lỗi'); await dlg.getByRole('button', { name:'Lưu', exact:true }).click()
  const reload = dlg.getByRole('button', { name:'Tải lại danh sách', exact:true }); await reload.waitFor()
  assert.equal(await input.isDisabled(), true); assert.equal(writes.length, 2)
  await reload.click()
  await dlg.locator('.topic-row').first().getByRole('button', { name:'Sửa', exact:true }).waitFor()
  assert.equal(await input.inputValue(), 'Chương sau lỗi'); assert.equal(await input.isDisabled(), true)
  // A concurrent writer changes the backend after this browser's last read.
  uncertain = false; chapters[0].topicName = 'Đã sửa ở nơi khác'
  await dlg.locator('.topic-row').first().getByRole('button', { name:'Sửa', exact:true }).click()
  await input.fill('Thay đổi xung đột'); await dlg.getByRole('button', { name:'Lưu', exact:true }).click()
  await reload.waitFor(); assert.equal(chapters[0].topicName, 'Đã sửa ở nơi khác')
  await reload.click(); await dlg.locator('.topic-row').first().getByRole('button', { name:'Sửa', exact:true }).waitFor()
  assert.equal(await input.inputValue(), 'Đã sửa ở nơi khác')
  await page.evaluate(async () => { (await import('/src/auth/authStore.js')).auth.role = 'gv' })
  assert.equal(await dlg.locator('.topic-row').first().getByRole('button', { name:'Sửa', exact:true }).isDisabled(), true)
  const denied = await page.evaluate(async () => (await import('/src/store.js')).renameTopic(7, 10, 'Đã sửa ở nơi khác', 'Không có quyền'))
  assert.equal(denied.ok, false); assert.equal(writes.length, 3)
  console.log('Topic manager: modal, primary style, validation, PUT payload, refresh, conflict and uncertain-write recovery passed with mocked HTTP')
} finally { await ctx.close(); await browser.close() }
