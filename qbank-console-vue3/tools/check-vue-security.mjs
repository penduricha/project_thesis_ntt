import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createServer } from 'vite'
const dom = new JSDOM('', { url: 'http://localhost/' })
for (const k of ['window', 'document', 'localStorage', 'sessionStorage', 'DOMParser', 'Node']) globalThis[k] = dom.window[k]
globalThis.BroadcastChannel = undefined
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
try {
  const { buildXml } = await server.ssrLoadModule('/src/services/moodleXml.js')
  const payload = '<img src=x onerror=alert(1)> & ]]> "'
  const xml = buildXml([{ c: 0, tp: 0, text: payload, fb: payload, o: [payload, 'b', 'c', 'd'], a: 0 }], { COURSES: [{ id:'X', name:'Y' }], code: () => 'Q', topicName: () => 'T' })
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  assert.equal(doc.querySelector('parsererror'), null)
  for (const node of [doc.querySelector('questiontext text'), doc.querySelector('generalfeedback text'), doc.querySelector('answer text')]) {
    assert.ok(node.textContent.includes('&lt;img'))
    assert.ok(!node.textContent.includes('<img'))
    const html = new DOMParser().parseFromString(node.textContent, 'text/html')
    assert.equal(html.querySelector('img'), null)
    assert.equal(html.body.textContent, payload)
  }
  const { S, resetQuestionSession, previewRole, isUiAdmin, myScope } = await server.ssrLoadModule('/src/store.js')
  const { auth, login } = await server.ssrLoadModule('/src/auth/authStore.js')
  const { REQUEST_STATUS } = await server.ssrLoadModule('/src/auth/AdminRepository.js')
  const { AdminAccount } = await server.ssrLoadModule('/src/auth/AdminAccount.js')
  assert.equal(new AdminAccount('9007199254740993', 'x').getAdminId(), '9007199254740993')
  assert.equal((await login('9223372036854775808', 'x')).getStatus(), REQUEST_STATUS.FAILED)
  assert.equal((await login(9007199254740992, 'x')).getStatus(), REQUEST_STATUS.FAILED)
  auth.isAuthenticated = true; auth.isDemo = false; auth.role = null; S.role = 'admin'
  assert.equal(isUiAdmin(), false); assert.equal(myScope().size, 0)
  auth.role = 'gv'; previewRole('admin'); assert.equal(isUiAdmin(), false)
  auth.role = 'admin'; S.role = 'admin'; assert.equal(isUiAdmin(), true)
  previewRole('gv:abc'); assert.equal(isUiAdmin(), false)
  S.xml = payload; S.xmlName = 'secret.xml'; S.log = [payload]; resetQuestionSession()
  assert.equal(S.xml, ''); assert.equal(S.xmlName, ''); assert.deepEqual(S.log, []); assert.equal(S.role, null)
  const { parseQuestionFile } = await server.ssrLoadModule('/src/services/courseQuestionImport.js')
  const file = text => ({ name: 'x.xml', size: Buffer.byteLength(text), arrayBuffer: async () => new TextEncoder().encode(text).buffer })
  await assert.rejects(parseQuestionFile(file('<!DOCTYPE quiz [<!ENTITY x "x">]><quiz/>')), e => e.key === 'courseImport.invalidXml')
  await assert.rejects(parseQuestionFile(file('<quiz>' + '<x/>'.repeat(20001) + '</quiz>')), e => e.key === 'courseImport.invalidXml')
  await assert.rejects(parseQuestionFile({ name: 'x.xml', size: 2 * 1024 * 1024 + 1 }), e => e.key === 'courseImport.fileSize')
  console.log('XML HTML escaping, role fail-closed, reset and bounded XML parser checks passed')
} finally { await server.close(); dom.window.close() }
