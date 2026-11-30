// Experimental coordinator + fake transport; not the production app or a real backend.
import assert from 'node:assert/strict'
import { indexedDB } from 'fake-indexeddb'
import { TransactionalSessionStore } from '../src/auth/transactionalSessionStore.js'
import { TransactionalAuthCoordinator } from '../src/auth/transactionalAuthCoordinator.js'

globalThis.BroadcastChannel = undefined
const jwt = (session, jti, type) => `x.${Buffer.from(JSON.stringify({ sub: '7', client: 'WEB', session_id: session, jti, token_type: type })).toString('base64url')}.signature`
const pair = (session, n) => ({ adminId: '7', accessToken: jwt(session, n, 'ACCESS'), refreshToken: jwt(session, n, 'REFRESH') })
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
const changed = e => e.code === 'AUTH_SESSION_CHANGED'
const uncertain = e => e.code === 'AUTH_REFRESH_UNCERTAIN'
async function withStores(run) {
  const name = `qbank-coordinator-${crypto.randomUUID()}`
  const a = new TransactionalSessionStore({ indexedDB, name }), b = new TransactionalSessionStore({ indexedDB, name })
  try { await run(a, b) } finally {
    a.close(); b.close()
    await new Promise((resolve, reject) => { const r = indexedDB.deleteDatabase(name); r.onsuccess = resolve; r.onerror = () => reject(r.error) })
  }
}

await withStores(async (a, b) => {
  const gate = deferred(), started = deferred()
  let refreshes = 0
  const transport = {
    login: async () => ({ success: true, data: pair('A', 1) }),
    refresh: async token => { refreshes++; assert.equal(token, pair('A', 1).refreshToken); started.resolve(); await gate.promise; return pair('A', 2) },
    logout: async () => true,
  }
  const x = new TransactionalAuthCoordinator({ store: a, transport, pollMs: 2 }), y = new TransactionalAuthCoordinator({ store: b, transport, pollMs: 2 })
  const signedIn = await x.login({ adminId: '7' })
  const first = x.refresh(signedIn.identity, pair('A', 1).accessToken)
  await started.promise
  const second = y.refresh(signedIn.identity, pair('A', 1).accessToken)
  gate.resolve()
  const results = await Promise.all([first, second])
  assert.equal(refreshes, 1, 'two tabs must not both submit the same refresh')
  assert.ok(results.every(s => s.refreshToken === pair('A', 2).refreshToken))
  assert.equal(await y.logout(signedIn.identity), true)
  assert.equal((await a.read()).session, null)
})

await withStores(async (a, b) => {
  const gate = deferred(), started = deferred()
  const x = new TransactionalAuthCoordinator({ store: a, transport: {
    login: async () => ({ success: true, data: pair('A', 1) }),
    refresh: async () => { started.resolve(); await gate.promise; return pair('A', 2) },
  }, pollMs: 2 })
  const y = new TransactionalAuthCoordinator({ store: b, transport: { login: async () => ({ success: true, data: pair('B', 1) }) } })
  const { identity } = await x.login({ adminId: '7' })
  const old = x.refresh(identity)
  await started.promise
  await y.login({ adminId: '7' })
  gate.resolve()
  await assert.rejects(old, changed)
  const state = await b.read()
  assert.equal(state.session.accessToken, pair('B', 1).accessToken)
  assert.equal(state.session.refreshToken, pair('B', 1).refreshToken)
})

await withStores(async (a, b) => {
  const gate = deferred(), started = deferred()
  let count = 0
  const transport = { login: async () => ({ success: true, data: pair('A', 1) }), refresh: async () => { count++; started.resolve(); await gate.promise; return pair('A', 2) } }
  const x = new TransactionalAuthCoordinator({ store: a, transport, pollMs: 2 }), y = new TransactionalAuthCoordinator({ store: b, transport, pollMs: 2, peerWaitMs: 10 })
  const { identity } = await x.login({ adminId: '7' })
  const old = x.refresh(identity)
  await started.promise
  await assert.rejects(y.refresh(identity), uncertain)
  gate.resolve()
  await assert.rejects(old, changed)
  assert.equal((await b.read()).session.status, 'uncertain')
  await assert.rejects(y.refresh(identity), uncertain)
  assert.equal(count, 1, 'no retry after a lost or timed-out response')
})

await withStores(async (a, b) => {
  const response = deferred(), started = deferred()
  const x = new TransactionalAuthCoordinator({ store: a, transport: { login: async () => { started.resolve(); return response.promise } } })
  const y = new TransactionalAuthCoordinator({ store: b, transport: { login: async () => ({ success: true, data: pair('B', 1) }) } })
  const signal = new AbortController()
  const old = x.login({ adminId: '7' }, { signal: signal.signal })
  await started.promise
  signal.abort()
  await y.login({ adminId: '7' })
  response.resolve({ success: true, data: pair('A', 1) })
  await assert.rejects(old, e => e.code === 'AUTH_LOGIN_CANCELLED')
  assert.equal((await b.read()).session.accessToken, pair('B', 1).accessToken)
})

await withStores(async (a, b) => {
  const x = new TransactionalAuthCoordinator({ store: a, transport: {
    login: async () => ({ success: true, data: pair('A', 1) }), refresh: async () => pair('A', 2),
  } })
  const login = await x.login({ adminId: '7' })
  await x.refresh(login.identity)
  assert.equal(await x.discardCancelledLogin(login.attemptId), true)
  assert.equal((await b.read()).session, null, 'abort after refresh still clears only the owned login')
  const newer = new TransactionalAuthCoordinator({ store: b, transport: { login: async () => ({ success: true, data: pair('B', 1) }) } })
  await newer.login({ adminId: '7' })
  assert.equal(await x.discardCancelledLogin(login.attemptId), false)
  assert.equal((await b.read()).session.accessToken, pair('B', 1).accessToken)
})

await withStores(async (a, b) => {
  const x = new TransactionalAuthCoordinator({ store: a, transport: {
    login: async () => ({ success: true, data: pair('A', 1) }), logout: async () => { throw new Error('response lost') },
  } })
  const { identity } = await x.login({ adminId: '7' })
  await assert.rejects(x.logout(identity), e => e.code === 'AUTH_LOGOUT_UNCERTAIN')
  assert.equal((await b.read()).session.status, 'uncertain')
  await assert.rejects(x.active(identity), uncertain)
})
console.log('Experimental coordinator: fake HTTP, multi-tab rotation, abort, logout and lost-response fences passed')
