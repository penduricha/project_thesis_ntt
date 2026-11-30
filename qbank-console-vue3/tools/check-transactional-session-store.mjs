// Tests the experimental coordinator only; production authentication is not yet migrated.
import assert from 'node:assert/strict'
import { indexedDB } from 'fake-indexeddb'
import { TransactionalSessionStore } from '../src/auth/transactionalSessionStore.js'

const name = `qbank-test-${crypto.randomUUID()}`
const a = new TransactionalSessionStore({ indexedDB, name })
const b = new TransactionalSessionStore({ indexedDB, name })
const jwt = (session, jti, type) => `x.${Buffer.from(JSON.stringify({ sub: '7', client: 'WEB', session_id: session, jti, token_type: type })).toString('base64url')}.signature`
const pair = (session, jti) => ({ adminId: '7', accessToken: jwt(session, jti, 'ACCESS'), refreshToken: jwt(session, jti, 'REFRESH') })
const claim = async (store, identity) => store.claimRefresh(identity, (await store.read()).revision)
async function login(store, session, n = 1) {
  const { revision } = await store.read()
  const id = await store.beginLogin(revision)
  assert.ok(id)
  assert.equal(await store.finishLogin(id, pair(session, n)), true)
}
try {
  await login(a, 'A')
  const identityA = (await a.read()).session.identity
  const claims = await Promise.all([claim(a, identityA), claim(b, identityA)])
  assert.equal(claims.filter(Boolean).length, 1, 'only one tab may claim a refresh')
  assert.equal(await a.finishRefresh(claims.find(Boolean).id, pair('A', 2)), true)
  let state = await b.read()
  assert.equal(state.session.accessToken, pair('A', 2).accessToken)
  assert.equal(state.session.refreshToken, pair('A', 2).refreshToken)

  const oldRefresh = await claim(a, identityA)
  assert.ok(oldRefresh)
  await login(b, 'B')
  assert.equal(await a.finishRefresh(oldRefresh.id, pair('A', 3)), false)
  state = await a.read()
  assert.equal(state.session.accessToken, pair('B', 1).accessToken)
  assert.equal(state.session.refreshToken, pair('B', 1).refreshToken)

  const oldLogout = await a.beginLogout(state.session.identity)
  assert.ok(oldLogout)
  await login(b, 'C')
  assert.equal(await a.finishLogout(oldLogout.id, true), false)
  state = await a.read()
  assert.equal(state.session.accessToken, pair('C', 1).accessToken)

  const lost = await claim(a, state.session.identity)
  assert.ok(lost)
  a.close() // An abandoned claim cannot be stolen by waiting or timing out.
  assert.equal(await claim(b, state.session.identity), null)
  assert.equal(await b.markRefreshUncertain(lost.id), true)
  assert.equal(await claim(b, state.session.identity), null)
  const failedLogin = await b.beginLogin((await b.read()).revision)
  assert.equal(await b.cancelLogin(failedLogin), true)
  assert.equal((await b.read()).session.status, 'uncertain')
  assert.equal(await b.finishRefresh(lost.id, pair('C', 2)), false)

  const revision = (await b.read()).revision
  const contenders = await Promise.all([a.beginLogin(revision), b.beginLogin(revision)])
  assert.equal(contenders.filter(Boolean).length, 1, 'stale revision cannot override a newer intent')
  const first = contenders.find(Boolean)
  const next = await b.beginLogin((await b.read()).revision)
  assert.equal(await a.finishLogin(first, pair('D', 1)), false)
  assert.equal(await b.finishLogin(next, pair('E', 1)), true)
  assert.equal((await b.read()).session.accessToken, pair('E', 1).accessToken)

  const before = await b.read()
  await assert.rejects(b.finishLogin('missing', { ...pair('A', 1), refreshToken: pair('B', 1).refreshToken }), /Uncorrelated/)
  assert.deepEqual(await b.read(), before, 'invalid pair cannot change storage')
  assert.throws(() => new TransactionalSessionStore({ indexedDB: null }), /IndexedDB/)
  // Corrupt or externally modified persisted pairs must never become authority.
  const db = await b.open()
  await new Promise((resolve, reject) => {
    const tx = db.transaction('state', 'readwrite')
    tx.objectStore('state').put({ ...before, session: { ...before.session, refreshToken: pair('A', 1).refreshToken } }, 'current')
    tx.oncomplete = resolve
    tx.onabort = () => reject(tx.error)
  })
  await assert.rejects(b.read(), /Invalid session database state/)
  await assert.rejects(b.claimRefresh(before.session.identity, before.revision), /Invalid session database state/)
  console.log('Experimental IndexedDB coordinator: transaction, stale intent and ambiguous refresh checks passed')
} finally {
  a.close(); b.close()
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name)
    request.onsuccess = resolve
    request.onerror = () => reject(request.error)
  })
}
