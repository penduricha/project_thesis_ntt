// Opt-in Vue integration only. The default build still uses legacy token keys;
// coordinated rollout and real Spring/Redis tests are required before enabling.
//
// One IndexedDB readwrite transaction owns both the decision and the write.
// No localStorage lock, lease timeout, or BroadcastChannel message is trusted
// as an atomicity/authorization primitive. A pending refresh is never silently
// reclaimed: the server may have consumed its token before the client died.
import { sessionIdentity } from './sessionIdentity.js'

const DB_VERSION = 1
const STORE = 'state'
const KEY = 'current'
const empty = () => ({ revision: 0, session: null, transition: null })
const newId = () => {
  if (typeof globalThis.crypto?.randomUUID !== 'function') throw new Error('Secure random UUID required')
  return globalThis.crypto.randomUUID()
}
const requireId = id => {
  if (typeof id !== 'string' || !id) throw new Error('Transition id required')
}

function validState(value) {
  if (!value || !Number.isSafeInteger(value.revision) || value.revision < 0 ||
      !(value.transition === null || (typeof value.transition === 'object' &&
        ['login', 'logout', 'refresh'].includes(value.transition.type) &&
        typeof value.transition.id === 'string' && value.transition.id.length > 0))) return false
  if (value.session === null) return true
  const session = value.session
  if (!session || typeof session !== 'object' || typeof session.adminId !== 'string' ||
      !['active', 'uncertain'].includes(session.status) ||
      (session.loginId !== undefined && (typeof session.loginId !== 'string' || !session.loginId))) return false
  try { return validateSession(session).identity === session.identity }
  catch { return false }
}

// JWT decode is only a correlation guard. The server still verifies signatures,
// session revocation, token types, and authorization. Opaque/legacy pairs cannot
// be correlated safely and must be handled by an explicit re-login/migration.
function validateSession({ accessToken, refreshToken, adminId }) {
  if (typeof accessToken !== 'string' || !accessToken || typeof refreshToken !== 'string' || !refreshToken ||
      (typeof adminId !== 'string' && typeof adminId !== 'number')) throw new Error('Invalid session')
  const identity = sessionIdentity(accessToken)
  if (!identity || identity.startsWith('token:') || identity !== sessionIdentity(refreshToken)) throw new Error('Uncorrelated token pair')
  let claims
  try { claims = JSON.parse(identity) } catch { throw new Error('Invalid session identity') }
  if (!Array.isArray(claims) || claims.length !== 3 || claims[0] !== String(adminId) || claims[1] !== 'WEB') {
    throw new Error('Session identity does not match account')
  }
  try {
    const tokenType = token => {
      const raw = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
      return JSON.parse(atob(raw.padEnd(Math.ceil(raw.length / 4) * 4, '='))).token_type
    }
    if (tokenType(accessToken) !== 'ACCESS' || tokenType(refreshToken) !== 'REFRESH') throw new Error('Wrong token type')
  } catch { throw new Error('Invalid token types') }
  return { accessToken, refreshToken, adminId: String(adminId), identity, status: 'active' }
}

export class TransactionalSessionStore {
  constructor({ indexedDB = globalThis.indexedDB, name = 'qbank-auth-transactional-v1' } = {}) {
    if (!indexedDB) throw new Error('IndexedDB is required')
    this.indexedDB = indexedDB
    this.name = name
    this.database = null
    this.opening = null
    this.openGeneration = 0
    this.listeners = new Set()
    this.channel = null
  }

  async open() {
    if (this.database) return this.database
    if (this.opening) return this.opening
    const generation = this.openGeneration
    this.opening = new Promise((resolve, reject) => {
      const request = this.indexedDB.open(this.name, DB_VERSION)
      let blocked = false
      request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE) }
      request.onerror = () => reject(request.error || new Error('Cannot open session database'))
      request.onblocked = () => { blocked = true; reject(new Error('Session database upgrade blocked')) }
      request.onsuccess = () => {
        const db = request.result
        if (blocked) { db.close(); return }
        if (generation !== this.openGeneration) { db.close(); reject(new Error('Session database closed')); return }
        db.onversionchange = () => { db.close(); if (this.database === db) this.database = null }
        this.database = db
        resolve(db)
      }
    }).finally(() => { this.opening = null })
    return this.opening
  }

  close() {
    this.openGeneration++
    this.database?.close()
    this.database = null
    this.channel?.close()
    this.channel = null
    this.listeners.clear()
  }

  // Notifications contain no credentials and are only hints. Receivers must
  // reread IndexedDB; delivery, ordering and availability are not guaranteed.
  subscribe(listener) {
    if (typeof listener !== 'function') throw new Error('Listener required')
    this.listeners.add(listener)
    if (!this.channel && typeof globalThis.BroadcastChannel === 'function') {
      this.channel = new BroadcastChannel(`qbank-session-changed:${this.name}`)
      this.channel.onmessage = event => { if (event.data?.type === 'changed') this._notifyLocal() }
    }
    return () => {
      this.listeners.delete(listener)
      if (this.listeners.size === 0) { this.channel?.close(); this.channel = null }
    }
  }

  _notifyLocal() {
    for (const listener of this.listeners) {
      try { listener() } catch { /* a subscriber cannot roll back a committed transaction */ }
    }
  }

  async read() {
    const db = await this.open()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const request = tx.objectStore(STORE).get(KEY)
      let state
      request.onsuccess = () => { state = request.result ?? empty() }
      tx.oncomplete = () => validState(state) ? resolve(state) : reject(new Error('Invalid session database state'))
      tx.onabort = tx.onerror = () => reject(tx.error || request.error || new Error('Session read failed'))
    })
  }

  async _update(decide) {
    const db = await this.open()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      const store = tx.objectStore(STORE)
      const request = store.get(KEY)
      let result, failure, changed = false
      request.onsuccess = () => {
        try {
          const state = request.result ?? empty()
          if (!validState(state)) throw new Error('Invalid session database state')
          const decision = decide(state)
          result = decision.result
          if (decision.next) {
            if (state.revision >= Number.MAX_SAFE_INTEGER) throw new Error('Session revision exhausted')
            store.put({ ...decision.next, revision: state.revision + 1 }, KEY)
            changed = true
          }
        } catch (error) { failure = error; tx.abort() }
      }
      tx.oncomplete = () => {
        if (changed) {
          this._notifyLocal()
          try {
            // Even a writer with no subscribers must notify listening peers.
            if (typeof globalThis.BroadcastChannel === 'function') {
              const sender = new BroadcastChannel(`qbank-session-changed:${this.name}`)
              sender.postMessage({ type: 'changed' })
              sender.close()
            }
          } catch { /* notifications are advisory; IndexedDB remains authoritative */ }
        }
        resolve(result)
      }
      tx.onabort = tx.onerror = () => reject(failure || tx.error || request.error || new Error('Session transaction failed'))
    })
  }

  async beginLogin(expectedRevision) {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new Error('Expected revision required')
    const id = newId()
    return this._update(state => {
      // An older caller cannot install a login intent over a newer session.
      if (state.revision !== expectedRevision) return { result: null }
      // A login may succeed on the server even when its response is lost; do
      // not resume a previously active session after an abandoned attempt.
      const session = state.session ? { ...state.session, status: 'uncertain' } : null
      return { next: { session, transition: { type: 'login', id } }, result: id }
    })
  }

  async finishLogin(id, tokens) {
    requireId(id)
    const session = { ...validateSession(tokens), loginId: id }
    return this._update(state => state.transition?.type === 'login' && state.transition.id === id
      ? { next: { session, transition: null }, result: true } : { result: false })
  }

  // A cancelled UI may discover that commit won the abort race. Remove only
  // the session installed by this exact attempt, never a newer login/logout.
  async discardLogin(id) {
    requireId(id)
    return this._update(state => {
      if (state.session?.loginId !== id || ['login', 'logout'].includes(state.transition?.type)) return { result: false }
      return { next: { session: null, transition: null }, result: true }
    })
  }

  async cancelLogin(id) {
    requireId(id)
    return this._update(state => state.transition?.type === 'login' && state.transition.id === id
      ? { next: { session: state.session, transition: null }, result: true } : { result: false })
  }

  async beginLogout(expectedIdentity) {
    if (!expectedIdentity) throw new Error('Logout identity required')
    const id = newId()
    return this._update(state => {
      if (!state.session || state.session.identity !== expectedIdentity || state.transition?.type === 'login' || state.transition?.type === 'logout') return { result: null }
      const session = state.transition?.type === 'refresh' ? { ...state.session, status: 'uncertain' } : state.session
      return { next: { session, transition: { type: 'logout', id } }, result: { id, session } }
    })
  }

  async finishLogout(id, confirmed) {
    requireId(id)
    if (typeof confirmed !== 'boolean') throw new Error('Logout confirmation required')
    return this._update(state => {
      if (state.transition?.type !== 'logout' || state.transition.id !== id) return { result: false }
      const session = confirmed ? null : state.session && { ...state.session, status: 'uncertain' }
      return { next: { session, transition: null }, result: true }
    })
  }

  async claimRefresh(expectedIdentity, expectedRevision) {
    if (!expectedIdentity || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new Error('Refresh identity and revision required')
    const id = newId()
    return this._update(state => {
      if (state.revision !== expectedRevision || !state.session || state.session.status !== 'active' || state.session.identity !== expectedIdentity || state.transition) return { result: null }
      return { next: { session: state.session, transition: { type: 'refresh', id } }, result: { id, session: state.session } }
    })
  }

  async finishRefresh(id, tokens) {
    requireId(id)
    const session = validateSession(tokens)
    return this._update(state => {
      if (state.transition?.type !== 'refresh' || state.transition.id !== id ||
          !state.session || state.session.identity !== session.identity ||
          state.session.accessToken === session.accessToken || state.session.refreshToken === session.refreshToken) return { result: false }
      return { next: { session: { ...session, loginId: state.session.loginId }, transition: null }, result: true }
    })
  }

  async markRefreshUncertain(id) {
    requireId(id)
    return this._update(state => {
      if (state.transition?.type !== 'refresh' || state.transition.id !== id || !state.session) return { result: false }
      return { next: { session: { ...state.session, status: 'uncertain' }, transition: null }, result: true }
    })
  }
}
