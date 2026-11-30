// Per-tab binding is only an intent. Every token selection and response fence
// must reread IndexedDB; notifications are hints, never authority.
import { TransactionalSessionStore } from './transactionalSessionStore.js'
import { TransactionalAuthCoordinator } from './transactionalAuthCoordinator.js'
import { createTransactionalAuthTransport } from './transactionalAuthTransport.js'

let store, coordinator, bound = null, timer = null, autoIdentity = null, autoFailure = null
const listeners = new Set()
export function currentIdentity() { return bound }
export function bindSession(identity) { bound = identity || null }
export function sessionStore() {
  if (!store) store = new TransactionalSessionStore()
  return store
}
export function coordinatorForSession() {
  if (!coordinator) coordinator = new TransactionalAuthCoordinator({ store: sessionStore(), transport: createTransactionalAuthTransport() })
  return coordinator
}
export function onSessionHint(listener) {
  listeners.add(listener)
  if (listeners.size === 1) sessionStore().subscribe(() => { for (const fn of listeners) fn() })
  return () => listeners.delete(listener)
}
function failure(code) { const e = new Error(code); e.code = code; return e }
function ensureBinding(expected) { if (!expected || bound !== expected) throw failure('AUTH_SESSION_CHANGED') }
function expiry(token) {
  try {
    const raw = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const exp = JSON.parse(atob(raw.padEnd(Math.ceil(raw.length / 4) * 4, '='))).exp
    return typeof exp === 'number' ? exp * 1000 : null
  } catch { return null }
}
function expiring(token) {
  const exp = expiry(token)
  return exp !== null && exp - Date.now() <= 60_000
}

// A pending refresh must be joined, not stolen or used while in flight.
export async function readSession(expected, { fresh = false } = {}) {
  for (;;) {
    ensureBinding(expected)
    const state = await sessionStore().read()
    ensureBinding(expected)
    if (!state.session || state.session.identity !== expected) throw failure('AUTH_SESSION_CHANGED')
    if (state.session.status !== 'active') throw failure('AUTH_REFRESH_UNCERTAIN')
    if (state.transition && state.transition.type !== 'refresh') throw failure('AUTH_SESSION_CHANGED')
    if (state.transition || (fresh && expiring(state.session.accessToken))) {
      await coordinatorForSession().refresh(expected, state.session.accessToken)
      fresh = false
      continue
    }
    return state.session
  }
}
export async function refreshSession(expected, staleToken) {
  ensureBinding(expected)
  await coordinatorForSession().refresh(expected, staleToken)
  return readSession(expected)
}

async function scheduleRefresh(expected, wake = false) {
  try {
    const session = await readSession(expected, { fresh: wake })
    if (autoIdentity !== expected || currentIdentity() !== expected) return
    const exp = expiry(session.accessToken)
    const delay = exp === null ? 240_000 : Math.max(exp - Date.now() - 60_000, 5000)
    clearTimeout(timer)
    timer = setTimeout(() => { void scheduleRefresh(expected, true) }, Math.min(delay, 2 ** 31 - 1))
  } catch (error) {
    if (autoIdentity === expected && currentIdentity() === expected) autoFailure?.(error)
  }
}
function wakeRefresh() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
  if (autoIdentity) void scheduleRefresh(autoIdentity, true)
}
export function startAutoRefresh(expected, onFailure) {
  stopAutoRefresh()
  autoIdentity = expected
  autoFailure = onFailure
  if (typeof window !== 'undefined') window.addEventListener('online', wakeRefresh)
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', wakeRefresh)
  void scheduleRefresh(expected)
}
export function stopAutoRefresh() {
  autoIdentity = null
  autoFailure = null
  clearTimeout(timer); timer = null
  if (typeof window !== 'undefined') window.removeEventListener('online', wakeRefresh)
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', wakeRefresh)
}
