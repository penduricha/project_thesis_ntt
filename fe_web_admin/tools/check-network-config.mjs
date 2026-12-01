import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'

const source = readFileSync(new URL('../src/services/NetworkConfiguration.js', import.meta.url), 'utf8')
function base(env) {
  const code = source.replace('const ENV = import.meta.env;', 'const ENV = testEnv;')
    .replace('export default class NetworkConfiguration', 'class NetworkConfiguration')
    + '\nresult = new NetworkConfiguration().requestSpringBoot();'
  const context = { testEnv: env, result: null }
  runInNewContext(code, context)
  return context.result
}
assert.equal(base({ PROD: true }), '/api/web')
assert.equal(base({ PROD: true, VITE_API_BASE_URL: '/api/web/' }), '/api/web')
assert.equal(base({ PROD: false }), 'http://localhost:8080/api/web')
for (const url of ['//evil.example/api', 'https://evil.example/api', '/api?token=x', '/api#x', '/\\evil']) {
  assert.throws(() => base({ PROD: true, VITE_API_BASE_URL: url }), undefined, url)
}
console.log('Restored admin: same-origin production API path checks passed')
