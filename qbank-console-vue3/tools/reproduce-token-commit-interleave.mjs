// Known unresolved bug: synthetic interleaving, not a browser/DB integration test.
// A refresh observes its old refresh token, then another tab installs B between
// A's two independent localStorage writes. The resulting pair is inconsistent.
// This intentionally asserts the bug and must not be used as a passing security test.
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const values = new Map([['accessToken', 'access-A'], ['refreshToken', 'refresh-A']])
let interleave = false
globalThis.BroadcastChannel = undefined
globalThis.localStorage = {
  getItem: key => values.get(key) ?? null,
  setItem(key, value) {
    values.set(key, value)
    if (interleave && key === 'accessToken' && value === 'access-A-new') {
      interleave = false
      // Simulates another browsing context between the two writes.
      values.set('accessToken', 'access-B')
      values.set('refreshToken', 'refresh-B')
    }
  },
  removeItem: key => values.delete(key),
}
const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'silent' })
try {
  const { TokenLogin } = await server.ssrLoadModule('/src/auth/TokenLogin.js')
  const { AdminService } = await server.ssrLoadModule('/src/auth/AdminService.js')
  const token = new TokenLogin('access-A', 'refresh-A')
  const service = new AdminService({ getAPIClientWithHeadersToken: () => ({ post: async () => ({
    status: 200, data: { data: { accessToken: 'access-A-new', refreshToken: 'refresh-A-new' } },
  }) }) })
  interleave = true
  assert.equal(await service.getDataToRenewTokens(token), true)
  assert.equal(values.get('accessToken'), 'access-B')
  assert.equal(values.get('refreshToken'), 'refresh-A-new')
  console.log('Known unresolved bug reproduced in a synthetic interleaving: B access / A refresh')
} finally { await server.close() }
