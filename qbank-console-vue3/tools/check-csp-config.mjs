// Verify both enforced vhost policies, their Report-Only companions, and the QBank inline theme hash.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const html = readFileSync('index.html', 'utf8')
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
assert.equal(scripts.length, 1)
const hash = createHash('sha256').update(scripts[0][1]).digest('base64')
const qbankReport = readFileSync('../deploy/nginx/snippets/qbank-csp-report.conf', 'utf8')
const qbankEnforce = readFileSync('../deploy/nginx/snippets/qbank-csp-enforce.conf', 'utf8')
const productionEnforce = readFileSync('../deploy/nginx/snippets/qbank-csp-enforce.conf.example', 'utf8')
const qbankNginx = readFileSync('../deploy/nginx/conf.d/qbank.conf', 'utf8')
const productionNginx = readFileSync('../deploy/nginx/production/qbank.conf.example', 'utf8')
const legacyHtml = readFileSync('../fe_web_admin/index.html', 'utf8')
const legacyNginx = readFileSync('../deploy/nginx/conf.d/admin.conf', 'utf8')
const legacyReport = readFileSync('../deploy/nginx/snippets/admin-csp-report.conf', 'utf8')
const legacyEnforce = readFileSync('../deploy/nginx/snippets/admin-csp-enforce.conf', 'utf8')
const policy = text => text.match(/add_header\s+Content-Security-Policy(?:-Report-Only)?\s+"([^"]+)"\s+always;/)?.[1]

const qbankReportPolicy = policy(qbankReport)
const qbankEnforcePolicy = policy(qbankEnforce)
const productionPolicy = policy(productionEnforce)
assert.ok(qbankReportPolicy?.includes(`'sha256-${hash}'`))
assert.ok(qbankEnforcePolicy?.includes(`'sha256-${hash}'`))
assert.ok(productionPolicy?.includes(`'sha256-${hash}'`))
assert.equal(qbankReportPolicy, qbankEnforcePolicy)
assert.match(qbankEnforcePolicy, /connect-src 'self' ws:\/\/qbank\.local;/)
assert.match(productionPolicy, /connect-src 'self' wss:\/\/qbank\.example\.invalid;/)
assert.doesNotMatch(productionPolicy, /(?:^|\s)(?:ws|wss):(?:\s|;)/, 'production CSP must not allow arbitrary WebSocket hosts')
assert.ok(qbankNginx.includes('include /etc/nginx/snippets/qbank-csp-enforce.conf;'))
assert.ok(qbankNginx.includes('include /etc/nginx/snippets/qbank-csp-report.conf;'))
assert.ok(productionNginx.includes('include /etc/nginx/snippets/qbank-csp-enforce.conf.example;'))
assert.ok(!qbankReportPolicy.includes('https://cdn.jsdelivr.net'))
assert.ok(!qbankReportPolicy.includes('https://fonts.googleapis.com'))
assert.ok(!/https:\/\/(fonts\.googleapis\.com|cdn\.jsdelivr\.net)/.test(html))

const legacyReportPolicy = policy(legacyReport)
const legacyEnforcePolicy = policy(legacyEnforce)
assert.ok(legacyReportPolicy)
assert.equal(legacyReportPolicy, legacyEnforcePolicy)
assert.ok(legacyNginx.includes('include /etc/nginx/snippets/admin-csp-enforce.conf;'))
assert.ok(legacyNginx.includes('include /etc/nginx/snippets/admin-csp-report.conf;'))
assert.match(legacyEnforcePolicy, /default-src 'self'/)
assert.match(legacyEnforcePolicy, /script-src 'self'; script-src-attr 'none'/)
assert.match(legacyEnforcePolicy, /object-src 'none';/)
assert.match(legacyEnforcePolicy, /frame-ancestors 'self'/)
assert.match(legacyEnforcePolicy, /connect-src 'self';/)
assert.ok([...legacyHtml.matchAll(/<script[^>]*>/gi)].every(([tag]) => /src=/i.test(tag)),
  'legacy admin document must not add inline scripts without updating the CSP')

console.log('Enforced/report QBank and admin CSP parity, exact WebSocket origins, theme hash and self-hosted assets verified')
