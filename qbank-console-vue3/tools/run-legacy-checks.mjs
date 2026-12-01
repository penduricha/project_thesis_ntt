// Compatibility regression tests explicitly exercise the dev-only legacy path.
import { spawnSync } from 'node:child_process'
const suites = {
  login: ['check-login-submit', 'check-auth-errors', 'check-refresh-races', 'check-refresh-multitab', 'check-auth-log-redaction', 'check-auth-session-transitions', 'check-authorized-session'],
  enrollment: ['check-enrollment-recovery', 'check-twofa-invalidation', 'check-session-isolation'],
}
const selected = suites[process.argv[2]]
if (!selected) throw new Error('Unknown legacy test suite')
for (const name of selected) {
  const result = spawnSync(process.execPath, [`tools/${name}.mjs`], { stdio: 'inherit', env: { ...process.env, VITE_TRANSACTIONAL_AUTH: 'false' } })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}
