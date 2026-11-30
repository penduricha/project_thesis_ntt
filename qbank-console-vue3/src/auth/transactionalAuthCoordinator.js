// Opt-in Vue coordinator; not yet validated against real Spring/Redis.
// Transport calls the existing server and returns parsed response bodies;
// IndexedDB remains the sole authority for transition/commit decisions.
import { sessionIdentity } from './sessionIdentity.js'

function failure(code) {
  const error = new Error(code)
  error.code = code
  return error
}
const abortError = () => failure('AUTH_LOGIN_CANCELLED')
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

export class TransactionalAuthCoordinator {
  constructor({ store, transport, peerWaitMs = 16_000, pollMs = 50 }) {
    if (!store || !transport) throw new Error('Store and transport are required')
    if (!Number.isFinite(peerWaitMs) || peerWaitMs < 0 || !Number.isFinite(pollMs) || pollMs <= 0) throw new Error('Invalid wait duration')
    this.store = store
    this.transport = transport
    this.peerWaitMs = peerWaitMs
    this.pollMs = pollMs
    this.inflight = new Map()
  }

  async active(expectedIdentity) {
    const { session, transition } = await this.store.read()
    if (!expectedIdentity || !session || session.identity !== expectedIdentity) throw failure('AUTH_SESSION_CHANGED')
    if (session.status !== 'active') throw failure('AUTH_REFRESH_UNCERTAIN')
    if (transition) throw failure('AUTH_TRANSITION_IN_PROGRESS')
    return session
  }

  // beginLogin is committed before sending HTTP. Every transition receives a
  // unique marker, so neither a late response nor an abort can replace B.
  async login(credentials, { signal } = {}) {
    if (signal?.aborted) throw abortError()
    const snapshot = await this.store.read()
    if (signal?.aborted) throw abortError()
    const id = await this.store.beginLogin(snapshot.revision)
    if (!id) throw failure('AUTH_SESSION_CHANGED')
    let aborted = Boolean(signal?.aborted)
    const cancel = () => { aborted = true; void this.store.cancelLogin(id).catch(() => {}) }
    signal?.addEventListener('abort', cancel, { once: true })
    try {
      if (aborted) throw abortError()
      const body = await this.transport.login(credentials, { signal })
      if (aborted || signal?.aborted) throw abortError()
      if (!body?.success) {
        await this.store.cancelLogin(id)
        return { success: false, body }
      }
      const tokens = { accessToken: body.data?.accessToken, refreshToken: body.data?.refreshToken, adminId: credentials.adminId }
      if (!await this.store.finishLogin(id, tokens)) throw failure('AUTH_SESSION_CHANGED')
      if (aborted || signal?.aborted) {
        await this.store.discardLogin(id)
        throw abortError()
      }
      return { success: true, identity: sessionIdentity(tokens.accessToken), attemptId: id }
    } catch (error) {
      await this.store.cancelLogin(id)
      if (aborted || signal?.aborted) {
        await this.store.discardLogin(id)
        throw abortError()
      }
      throw error
    } finally {
      signal?.removeEventListener('abort', cancel)
    }
  }

  // This is also needed by the UI while its profile request is in flight.
  async discardCancelledLogin(attemptId) {
    await this.store.cancelLogin(attemptId)
    return this.store.discardLogin(attemptId)
  }

  async logout(expectedIdentity) {
    const claim = await this.store.beginLogout(expectedIdentity)
    if (!claim) throw failure('AUTH_SESSION_CHANGED')
    let confirmed = false
    try {
      confirmed = (await this.transport.logout({ accessToken: claim.session.accessToken, refreshToken: claim.session.refreshToken })) === true
    } catch {
      // A failed/aborted response does not prove whether the server revoked it.
    }
    if (!await this.store.finishLogout(claim.id, confirmed)) throw failure('AUTH_SESSION_CHANGED')
    if (!confirmed) throw failure('AUTH_LOGOUT_UNCERTAIN')
    return true
  }

  refresh(expectedIdentity, staleToken = null) {
    if (!expectedIdentity) return Promise.reject(failure('AUTH_SESSION_CHANGED'))
    if (!this.inflight.has(expectedIdentity)) {
      const flight = this._refresh(expectedIdentity, staleToken).finally(() => {
        if (this.inflight.get(expectedIdentity) === flight) this.inflight.delete(expectedIdentity)
      })
      this.inflight.set(expectedIdentity, flight)
    }
    return this.inflight.get(expectedIdentity)
  }

  async _refresh(expectedIdentity, staleToken) {
    const deadline = Date.now() + this.peerWaitMs
    let reference = staleToken
    let contested = false
    for (;;) {
      const state = await this.store.read()
      const session = state.session
      if (!session || session.identity !== expectedIdentity) throw failure('AUTH_SESSION_CHANGED')
      if (session.status !== 'active') throw failure('AUTH_REFRESH_UNCERTAIN')
      if (reference === null) reference = session.accessToken
      if (!state.transition && (staleToken || contested) && session.accessToken !== reference) return session
      if (state.transition && state.transition.type !== 'refresh') throw failure('AUTH_SESSION_CHANGED')
      if (!state.transition) {
        const claim = await this.store.claimRefresh(expectedIdentity, state.revision)
        if (claim) {
          try {
            const tokens = await this.transport.refresh(claim.session.refreshToken)
            if (!await this.store.finishRefresh(claim.id, { ...tokens, adminId: claim.session.adminId })) {
              // If this claim still exists, the response was not a valid
              // rotation. Otherwise a newer transition owns the store.
              const marked = await this.store.markRefreshUncertain(claim.id)
              throw failure(marked ? 'AUTH_REFRESH_UNCERTAIN' : 'AUTH_SESSION_CHANGED')
            }
            return await this.active(expectedIdentity)
          } catch (error) {
            // Includes lost/malformed responses: never repeat a potentially
            // consumed refresh token. A stale claim cannot affect a new session.
            await this.store.markRefreshUncertain(claim.id)
            throw error?.code === 'AUTH_SESSION_CHANGED' ? error : failure('AUTH_REFRESH_UNCERTAIN')
          }
        }
        contested = true
        continue
      }
      contested = true
      const remaining = deadline - Date.now()
      if (remaining <= 0) {
        // Reject the old result instead of taking over its possibly consumed
        // token. A late successful response cannot commit after this CAS.
        await this.store.markRefreshUncertain(state.transition.id)
        throw failure('AUTH_REFRESH_UNCERTAIN')
      }
      await wait(Math.min(this.pollMs, remaining))
    }
  }
}
