// JWT claims here are only a client-side correlation marker, never an authorization decision.
// The server verifies the signature. Refresh rotates jti but preserves session_id.
export function sessionIdentity(token) {
  if (!token) return null
  try {
    const raw = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const p = JSON.parse(atob(raw.padEnd(Math.ceil(raw.length / 4) * 4, '=')))
    if (p.session_id && p.sub && p.client) return JSON.stringify([p.sub, p.client, p.session_id])
  } catch { /* Legacy/test tokens can only be correlated by their exact value. */ }
  return `token:${token}`
}
export function assertSession(expected, token) {
  if (!expected || expected !== sessionIdentity(token)) {
    const error = new Error('Authentication session changed')
    error.code = 'AUTH_SESSION_CHANGED'
    throw error
  }
}
