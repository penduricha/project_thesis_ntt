// HTTP contract checks for the isolated adapter; no server or live Vue auth.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
try {
  const { createTransactionalAuthTransport } = await vite.ssrLoadModule('/src/auth/transactionalAuthTransport.js')
  let calls = [], handler
  const client = {
    async post(path, body, options) { calls.push({ method: 'post', path, body, options }); return handler() },
    async get(path, options) { calls.push({ method: 'get', path, options }); return handler() },
  }
  const transport = createTransactionalAuthTransport(client)
  const controller = new AbortController()
  handler = () => ({ status: 200, data: { success: true, data: { accessToken: 'a', refreshToken: 'r' } } })
  assert.equal((await transport.login({ adminId: 7, password: 'p' }, { signal: controller.signal })).success, true)
  assert.equal(calls[0].path, '/admin/auth/login')
  assert.deepEqual(calls[0].body, { adminId: 7, password: 'p' })
  assert.equal(calls[0].options.headers['X-Qbank-Session-Protocol'], 'idb-v1')
  assert.equal(calls[0].options.signal, controller.signal)
  handler = () => Promise.reject({ response: { status: 401, data: { success: false, data: { code: 'TOTP_INVALID' } } } })
  assert.equal((await transport.login({ adminId: 7, password: 'p', totpCode: '001234' })).data.code, 'TOTP_INVALID')
  assert.equal(calls[1].path, '/admin/auth/login/totp')
  assert.equal(calls[1].body.totpCode, '001234')
  handler = () => Promise.reject({ response: { status: 429, data: { success: false, data: { code: 'LOCKED', retryAfterSeconds: 30 } } } })
  assert.equal((await transport.login({ adminId: 7, password: 'p' })).data.retryAfterSeconds, 30)
  handler = () => Promise.reject({ response: { status: 426, data: { success: false } } })
  await assert.rejects(transport.login({ adminId: 7, password: 'p' }), error => error.code === 'AUTH_CLIENT_UPGRADE_REQUIRED')
  handler = () => Promise.reject({ response: { status: 503, data: { success: false } } })
  await assert.rejects(transport.login({ adminId: 7, password: 'p' }))
  handler = () => ({ status: 200, data: { data: { accessToken: 'a2', refreshToken: 'r2', adminId: 7 } } })
  assert.deepEqual(await transport.refresh('r1'), { accessToken: 'a2', refreshToken: 'r2' })
  assert.equal(calls.at(-1).options.headers.Authorization, 'Bearer r1')
  handler = () => ({ status: 200, data: { data: { accessToken: 'a2' } } })
  await assert.rejects(transport.refresh('r1'), error => error.code === 'AUTH_INVALID_RESPONSE')
  handler = () => ({ status: 200, data: { status: 200 } })
  assert.equal(await transport.logout({ accessToken: 'a2', refreshToken: 'r2' }), true)
  assert.deepEqual(calls.at(-1).body, { accessToken: 'a2', refreshToken: 'r2' })
  handler = () => ({ status: 200, data: { status: 401 } })
  assert.equal(await transport.logout({ accessToken: 'a2', refreshToken: 'r2' }), false)
  console.log('Experimental Spring transport: login/TOTP, upgrade gate, refresh and logout contract passed')
} finally { await vite.close() }
