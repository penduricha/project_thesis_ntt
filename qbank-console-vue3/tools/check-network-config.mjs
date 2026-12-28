import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'

const src = readFileSync(new URL('../src/config.js', import.meta.url), 'utf8')
const viteConfig = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8')
function config(env) {
  const code = src.replace('const ENV = import.meta.env', 'const ENV = testEnv')
    .replaceAll('export const ', 'const ') + '\nresult = { API_BASE, DEMO_MODE, COOKIE_AUTH, TRANSACTIONAL_AUTH }'
  const context = { testEnv: env, result: null, URL }
  runInNewContext(code, context)
  return context.result
}
assert.equal(config({ PROD: true }).API_BASE, '/api/web')
assert.equal(config({ PROD: true }).COOKIE_AUTH, true)
assert.equal(config({ PROD: true }).TRANSACTIONAL_AUTH, false)
assert.equal(config({ PROD: false, VITE_TRANSACTIONAL_AUTH: 'false' }).TRANSACTIONAL_AUTH, false)
assert.equal(config({ PROD: true, VITE_API_BASE_URL: '/api/web/' }).API_BASE, '/api/web')
assert.equal(config({ PROD: true, VITE_API_BASE_URL: 'https://qbank.example/api/web' }).API_BASE, 'https://qbank.example/api/web')
for (const url of ['http://example.org/api/web', '//evil.example/api', 'https://u:p@example.org/api', 'https://example.org/api?token=x', '/api?token=x', '/api#fragment']) {
  assert.throws(() => config({ PROD: true, VITE_API_BASE_URL: url }), undefined, url)
}
assert.equal(config({ PROD: false }).API_BASE, '/api/web', 'local dev should use Vite proxy by default')
assert.equal(config({ PROD: false, VITE_DEMO_MODE: 'true' }).API_BASE, '/api/web')
assert.equal(config({ PROD: false, VITE_SPRING_PROTOCOL: 'http' }).API_BASE, 'http://localhost:8080/api/web',
  'legacy direct Spring configuration remains supported when explicitly set')
assert.equal(config({ PROD: false, VITE_API_BASE_URL: 'http://localhost:8080/api/web' }).API_BASE,
  'http://localhost:8080/api/web')
assert.throws(() => config({ PROD: true, VITE_DEMO_MODE: ' TRUE ' }), /Demo mode/)
assert.throws(() => config({ PROD: true, VITE_TRANSACTIONAL_AUTH: 'true' }), /IndexedDB web-token auth is disabled/)
assert.throws(() => config({ PROD: false, VITE_TRANSACTIONAL_AUTH: 'invalid' }), /Invalid VITE_TRANSACTIONAL_AUTH/)
assert.match(viteConfig, /['"]\/api['"]\s*:\s*\{[\s\S]*?target:\s*['"]http:\/\/localhost:8080['"][\s\S]*?ws:\s*true/,
  'Vite must proxy the same-origin API path and upgrade its WebSocket requests')
console.log('Production same-origin/HTTPS, Vite WebSocket proxy and demo-mode configuration checks passed')
