import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'

const src = readFileSync(new URL('../src/config.js', import.meta.url), 'utf8')
function base(env) {
  const code = src.replace('const ENV = import.meta.env', 'const ENV = testEnv')
    .replaceAll('export const ', 'const ') + '\nresult = { API_BASE, DEMO_MODE }'
  const context = { testEnv: env, result: null, URL }
  runInNewContext(code, context)
  return context.result.API_BASE
}
assert.equal(base({ PROD: true }), '/api/web')
assert.equal(base({ PROD: true, VITE_API_BASE_URL: '/api/web/' }), '/api/web')
assert.equal(base({ PROD: true, VITE_API_BASE_URL: 'https://qbank.example/api/web' }), 'https://qbank.example/api/web')
for (const url of ['http://example.org/api/web', '//evil.example/api', 'https://u:p@example.org/api', 'https://example.org/api?token=x', '/api?token=x', '/api#fragment']) {
  assert.throws(() => base({ PROD: true, VITE_API_BASE_URL: url }), undefined, url)
}
assert.equal(base({ PROD: false }), 'http://localhost:8080/api/web')
assert.equal(base({ PROD: false, VITE_DEMO_MODE: 'true' }), 'http://localhost:8080/api/web')
assert.throws(() => base({ PROD: true, VITE_DEMO_MODE: ' TRUE ' }), /Demo mode/)
console.log('Production same-origin/HTTPS and demo-mode configuration checks passed')
