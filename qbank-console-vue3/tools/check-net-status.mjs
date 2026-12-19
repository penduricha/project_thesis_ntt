import assert from 'node:assert/strict'
import { createServer } from 'vite'

process.env.VITE_API_BASE_URL = '/api/web'
const previous = {
  WebSocket: globalThis.WebSocket,
  location: globalThis.location,
  window: globalThis.window,
  document: globalThis.document,
  fetch: globalThis.fetch,
}
const listeners = new Map()
let fetchCalls = 0
let holdPongs = false
const sockets = []

class FakeWebSocket {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3

  constructor(url) {
    this.url = String(url)
    this.readyState = FakeWebSocket.CONNECTING
    this.sent = []
    sockets.push(this)
    queueMicrotask(() => {
      if (this.readyState !== FakeWebSocket.CONNECTING) return
      this.readyState = FakeWebSocket.OPEN
      this.onopen?.()
      this.emit({ type: 'ready', data: { pingIntervalSec: 12 } })
    })
  }

  send(raw) {
    const frame = JSON.parse(raw)
    this.sent.push(frame)
    if (frame.type === 'ping' && !holdPongs) {
      queueMicrotask(() => this.reply(frame))
    }
  }

  reply(frame) { this.emit({ type: 'pong', data: { t: frame.data.t } }) }

  replyToLastPing() {
    const ping = [...this.sent].reverse().find(frame => frame.type === 'ping')
    if (ping) this.reply(ping)
  }

  emit(frame) { this.onmessage?.({ data: JSON.stringify(frame) }) }

  close(code = 1000) {
    this.readyState = FakeWebSocket.CLOSED
    this.onclose?.({ code })
  }

  closeFromServer(code = 1011) {
    this.readyState = FakeWebSocket.CLOSED
    this.onclose?.({ code })
  }
}

globalThis.WebSocket = FakeWebSocket
globalThis.location = { href: 'http://qbank.test/settings' }
globalThis.window = {
  addEventListener: (type, handler) => listeners.set(type, handler),
  removeEventListener: type => listeners.delete(type),
}
globalThis.fetch = async () => {
  fetchCalls++
  throw new Error('The Spring banner must not use HTTP polling')
}

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
let stop
try {
  const { API_BASE } = await server.ssrLoadModule('/src/config.js')
  const { net, isOffline, isOnline, startHealthCheck, probe } = await server.ssrLoadModule('/src/netStatus.js')
  holdPongs = true
  stop = startHealthCheck()
  await waitFor(() => net.status === 'online')

  const pendingProbe = probe()
  await Promise.resolve()
  assert.equal(sockets[0].sent.filter(frame => frame.type === 'ping').length, 1,
    'probe must share the initial in-flight ping instead of sending a burst')
  assert.equal(net.status, 'online', 'a second probe must not mark a healthy pending ping offline')
  sockets[0].replyToLastPing()
  assert.equal(await pendingProbe, true, 'the pending probe resolves with the pong')
  assert.equal(await probe(), true, 'a just-completed round trip is fresh probe evidence')
  assert.equal(sockets[0].sent.filter(frame => frame.type === 'ping').length, 1,
    'a sub-second probe must not create another heartbeat')
  holdPongs = false

  assert.equal(sockets.length, 1)
  assert.equal(sockets[0].url, `ws://qbank.test${API_BASE}/system/availability/ws`,
    'monitor must use the backend WebSocket route through the configured API base')
  assert.equal(sockets[0].sent[0]?.type, 'ping')
  assert.equal(isOnline.value, true)
  assert.equal(fetchCalls, 0, 'no HTTP probe or polling is used')

  sockets[0].closeFromServer()
  assert.equal(isOffline.value, true, 'a closed Spring socket raises the outage state')
  const retryResult = await probe()
  assert.equal(retryResult, true, 'manual retry reconnects through a new WebSocket')
  assert.equal(sockets.length, 2)
  assert.equal(net.status, 'online', 'ready/pong recovery clears the outage state')
  assert.equal(net.showRecoveryNotice, true, 'offline-to-online recovery shows a temporary success notice')
  assert.equal(fetchCalls, 0)
  await new Promise(resolve => setTimeout(resolve, 3600))
  assert.equal(net.showRecoveryNotice, false, 'the recovery notice clears after about 3.5 seconds')
  console.log('Spring WebSocket availability: ready/pong, coalesced in-flight probes, sub-second ping throttling, outage recovery and no-HTTP-polling checks passed')
} finally {
  stop?.()
  await server.close()
  globalThis.WebSocket = previous.WebSocket
  globalThis.location = previous.location
  globalThis.window = previous.window
  if (previous.document === undefined) delete globalThis.document
  else globalThis.document = previous.document
  globalThis.fetch = previous.fetch
}

function waitFor(predicate, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const tick = () => {
      if (predicate()) return resolve()
      if (Date.now() - started >= timeoutMs) return reject(new Error('timed out waiting for WebSocket state'))
      setTimeout(tick, 1)
    }
    tick()
  })
}
