// Prevent the separately activated enforcement candidate drifting from Report-Only.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const html = readFileSync('index.html', 'utf8')
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
assert.equal(scripts.length, 1)
const hash = createHash('sha256').update(scripts[0][1]).digest('base64')
const report = readFileSync('../deploy/nginx/snippets/qbank-csp-report.conf', 'utf8')
const enforce = readFileSync('../deploy/nginx/snippets/qbank-csp-enforce.conf.example', 'utf8')
const policy = text => text.match(/add_header\s+Content-Security-Policy(?:-Report-Only)?\s+"([^"]+)"\s+always;/)?.[1]
assert.ok(report.includes(`'sha256-${hash}'`))
assert.equal(policy(report), policy(enforce))
assert.ok(!policy(report).includes('https://cdn.jsdelivr.net'))
assert.ok(!policy(report).includes('https://fonts.googleapis.com'))
assert.match(policy(report), /connect-src 'self' ws: wss:/, 'same-origin WebSocket heartbeat and 2FA socket must be allowed')
assert.ok(!/https:\/\/(fonts\.googleapis\.com|cdn\.jsdelivr\.net)/.test(html))
console.log('CSP hash, report/enforcement parity and self-hosted assets verified')
