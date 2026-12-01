import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { AdminAccount } from '../src/model/AdminAccount.js'
import { TokenLogin } from '../src/model/TokenLogin.js'

const secret = 'UNIT_TEST_PASSWORD_NOT_FOR_LOGS'
assert(!String(new AdminAccount(1, secret)).includes(secret))
assert(!String(new TokenLogin(secret, secret)).includes(secret))
function check(path) {
  for (const item of readdirSync(path, { withFileTypes: true })) {
    const target = join(path, item.name)
    if (item.isDirectory()) check(target)
    else if (/\.(js|vue)$/.test(item.name)) {
      const text = readFileSync(target, 'utf8')
      assert(!/console\.(?:error|warn|log)\([^\n]*(?:,\s*error(?:\.message)?\s*\))/i.test(text),
        `Error objects can contain credentials: ${target}`)
    }
  }
}
check(new URL('../src/', import.meta.url).pathname)
console.log('Restored admin: credential string and error log checks passed')
