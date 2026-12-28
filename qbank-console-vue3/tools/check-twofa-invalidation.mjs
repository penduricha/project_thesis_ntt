import assert from 'node:assert/strict'
import { createServer } from 'vite'

process.env.VITE_TRANSACTIONAL_AUTH = 'false'
process.env.VITE_API_BASE_URL = '/api/web'
// Node exposes BroadcastChannel, but the browser's app-wide auth channel would
// keep this isolated SSR test process alive after all assertions complete.
globalThis.BroadcastChannel = undefined
const storage = new Map()
const localStorage = {
  get length() { return storage.size },
  getItem: key => storage.has(key) ? storage.get(key) : null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: key => storage.delete(key),
  key: index => [...storage.keys()][index] ?? null,
}
const payload = Buffer.from(JSON.stringify({
  sub: '7', client: 'WEB', session_id: '9f573a81-7cb3-42ee-bab5-e69f2c90e017',
  token_type: 'ACCESS', exp: Math.floor(Date.now() / 1000) + 3600,
})).toString('base64url')
const accessToken = `x.${payload}.signature`
storage.set('accessToken', accessToken) // legacy key must be purged; active auth is installed below in memory.
globalThis.localStorage = localStorage
globalThis.location = { href: 'https://qbank.test/settings' }
const sockets = []

class FakeWebSocket {
  static OPEN = 1
  static CLOSED = 3

  constructor(url) {
    this.url = String(url)
    this.readyState = 0
    this.sent = []
    sockets.push(this)
    queueMicrotask(() => {
      if (this.readyState !== 0) return
      this.readyState = FakeWebSocket.OPEN
      this.onopen?.()
      this.emit({ type: 'ready', data: { pingIntervalSec: 30 } })
    })
  }

  send(raw) {
    const frame = JSON.parse(raw)
    this.sent.push(frame)
    if (frame.type === 'ping') queueMicrotask(() => this.emit({ type: 'pong', data: { t: frame.data.t } }))
  }

  emit(frame) { this.onmessage?.({ data: JSON.stringify(frame) }) }

  close(code = 1000) {
    this.readyState = FakeWebSocket.CLOSED
    this.onclose?.({ code })
  }
}

globalThis.WebSocket = FakeWebSocket

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
try {
  const { EnrollmentRepository } = await server.ssrLoadModule('/src/auth/EnrollmentRepository.js')
  const { TokenLogin } = await server.ssrLoadModule('/src/auth/TokenLogin.js')
  new TokenLogin(accessToken, TokenLogin.COOKIE_SESSION)

  // The status watcher must request a short-lived ticket, use WebSocket (not
  // SSE), and treat event data as an invalidation rather than authoritative state.
  const issuedTickets = []
  const ticketService = {
    async postDataToIssueTwoFaWsTicket() {
      const ticket = `ticket-${issuedTickets.length}-abcdefghijklmnopqrstuvwxyz0123456789`
      issuedTickets.push(ticket)
      return { status: 200, data: { ticket, expiresInSec: 30 } }
    },
  }
  const repository = new EnrollmentRepository(ticketService)
  const changes = []
  let connected = false
  const stopSocket = repository.watchTwoFaStatus(null, {
    onChange: status => changes.push(status),
    onConnectionChange: value => { connected = value },
  })
  await waitFor(() => connected && changes.length === 1)
  assert.equal(sockets.length, 1)
  const socketUrl = new URL(sockets[0].url)
  assert.equal(socketUrl.protocol, 'wss:')
  assert.equal(socketUrl.pathname, '/api/web/admin/2fa/events/ws')
  assert.equal(socketUrl.searchParams.get('ticket'), issuedTickets[0])
  assert.equal(sockets[0].sent[0]?.type, 'ping')

  sockets[0].emit({ type: '2fa.status.changed', data: { status: 'ENABLED' } })
  assert.deepEqual(changes, [null, null], 'socket payload is ignored; caller reloads authoritative REST status')
  stopSocket()
  assert.equal(sockets[0].readyState, FakeWebSocket.CLOSED)

  // Exercise the store lifecycle: an ENABLED account must keep the WebSocket
  // open, then a Flutter disable invalidation reloads status and updates the
  // state used by QBank's badge without navigation or a manual refresh.
  let serverStatus = 'ENABLED'
  let onServerEvent
  let streamStarts = 0
  let streamStops = 0
  EnrollmentRepository.prototype.getTwoFaStatus = async () => ({
    success: true, status: serverStatus, pendingExpiresInSeconds: 0, credentialId: null,
  })
  EnrollmentRepository.prototype.watchTwoFaStatus = (_token, handlers) => {
    streamStarts++
    onServerEvent = handlers.onChange
    return () => { streamStops++ }
  }

  const { auth } = await server.ssrLoadModule('/src/auth/authStore.js')
  auth.isAuthenticated = true
  auth.isDemo = false
  auth.adminId = 7
  const { S, loadTfaStatus, resetQuestionSession } = await server.ssrLoadModule('/src/store.js')
  await loadTfaStatus()
  assert.equal(S.tfa.st, 'ENABLED')
  assert.equal(streamStarts, 1, 'status socket stays open in ENABLED state')

  serverStatus = 'NOT_ENABLED'
  await onServerEvent(null)
  for (let attempt = 0; S.tfa.st !== 'NOT_ENABLED' && attempt < 20; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 0))
  }
  assert.equal(S.tfa.st, 'NOT_ENABLED', 'disable invalidation updates the UI state after REST reload')
  assert.equal(streamStarts, 1, 'status change must not drop or duplicate the live socket')

  resetQuestionSession()
  assert.equal(streamStops, 1, 'logout/session reset closes the socket')
  auth.isAuthenticated = false
  console.log('2FA WebSocket: ticket auth, invalidation-only payload, ENABLED → NOT_ENABLED update and cleanup passed')
} finally {
  await server.close()
  globalThis.WebSocket = undefined
  globalThis.location = undefined
}

function waitFor(predicate, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const tick = () => {
      if (predicate()) return resolve()
      if (Date.now() - started >= timeoutMs) return reject(new Error('timed out waiting for 2FA WebSocket'))
      setTimeout(tick, 1)
    }
    tick()
  })
}
