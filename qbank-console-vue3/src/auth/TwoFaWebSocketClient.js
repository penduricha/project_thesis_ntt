import { API_BASE } from '../config.js'

const READY_TIMEOUT_MS = 8000
const PONG_TIMEOUT_MS = 7000
const STABLE_RESET_MS = 10000
const MAX_BACKOFF_MS = 30000
const REAUTH_DELAY_MS = 60000

/**
 * Authenticated, one-way 2FA status socket. The client only sends liveness pings; the server sends invalidations,
 * and each invalidation/reconnect makes the caller reload status over REST. The one-use ticket is never logged.
 */
export class TwoFaWebSocketClient {
  constructor({ requestTicket, WebSocketImpl = globalThis.WebSocket, random = Math.random }) {
    this.requestTicket = requestTicket
    this.WebSocketImpl = WebSocketImpl
    this.random = random
    this.running = false
    this.generation = 0
    this.attempt = 0
    this.socket = null
    this.handlers = null
    this.connected = false
    this.pingTimer = null
    this.pongTimer = null
    this.readyTimer = null
    this.reconnectTimer = null
    this.stableTimer = null
    this.pendingPing = null
  }

  start(handlers = {}) {
    if (this.running) return () => this.stop()
    this.running = true
    this.handlers = handlers
    this._notifyConnection(false)
    void this._connect()
    return () => this.stop()
  }

  stop() {
    if (!this.running) return
    this.running = false
    this.generation++
    this._cancelTimers()
    const socket = this.socket
    this.socket = null
    if (socket) {
      socket.onclose = null
      socket.onerror = null
      try { socket.close(1000, 'client stopped') } catch { /* already closed */ }
    }
    this._notifyConnection(false)
    this.handlers = null
  }

  async _connect() {
    if (!this.running) return
    const generation = ++this.generation
    this._cancelTimers()
    this.pendingPing = null
    this._closeStaleSocket()
    this._notifyConnection(false)

    let response
    try {
      response = await this.requestTicket()
    } catch {
      if (this._isCurrent(generation)) this._scheduleReconnect()
      return
    }
    if (!this._isCurrent(generation)) return

    const status = Number(response?.status) || null
    const ticket = response?.data?.ticket ?? response?.data?.data?.ticket
    if (status !== 200 || typeof ticket !== 'string' || ticket.length < 32 || ticket.length > 128) {
      this._scheduleReconnect(status === 401 ? REAUTH_DELAY_MS : null)
      return
    }
    if (typeof this.WebSocketImpl !== 'function') {
      this._scheduleReconnect()
      return
    }

    let socket
    try {
      socket = new this.WebSocketImpl(this._url(ticket))
    } catch {
      this._scheduleReconnect()
      return
    }
    this.socket = socket
    this.readyTimer = setTimeout(() => this._fail(generation), READY_TIMEOUT_MS)
    socket.onmessage = event => this._onMessage(generation, event?.data)
    socket.onerror = () => this._fail(generation)
    socket.onclose = event => this._onClose(generation, event?.code)
    // Do not log the URL: it contains the one-use ticket.
  }

  _url(ticket) {
    const locationHref = globalThis.location?.href
    if (!locationHref) throw new Error('A browser location is required for the status socket')
    const endpoint = `${API_BASE.replace(/\/+$/, '')}/admin/2fa/events/ws`
    const url = new URL(endpoint, locationHref)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set('ticket', ticket)
    return url.toString()
  }

  _onMessage(generation, raw) {
    if (!this._isCurrent(generation) || typeof raw !== 'string') return
    let frame
    try { frame = JSON.parse(raw) } catch { return }
    if (!frame || typeof frame !== 'object' || !frame.data || typeof frame.data !== 'object') return

    if (frame.type === 'ready') {
      if (this.connected) return
      clearTimeout(this.readyTimer)
      this.readyTimer = null
      this._notifyConnection(true)
      this._startHeartbeat(generation, frame.data.pingIntervalSec)
      this.stableTimer = setTimeout(() => {
        if (this._isCurrent(generation)) this.attempt = 0
      }, STABLE_RESET_MS)
      this.handlers?.onChange?.(null)
      return
    }
    if (frame.type === '2fa.status.changed') {
      // The event payload is intentionally ignored. Reload authenticated, authoritative status instead.
      this.handlers?.onChange?.(null)
      return
    }
    if (frame.type === 'pong' && String(frame.data.t ?? '') === this.pendingPing) {
      clearTimeout(this.pongTimer)
      this.pongTimer = null
      this.pendingPing = null
    }
  }

  _startHeartbeat(generation, rawInterval) {
    const intervalSec = Math.max(5, Math.min(60, Number(rawInterval) || 15))
    const ping = () => {
      if (!this._isCurrent(generation) || !this.connected) return
      if (this.pendingPing !== null) {
        this._fail(generation)
        return
      }
      const socket = this.socket
      if (!socket || socket.readyState !== (this.WebSocketImpl.OPEN ?? 1)) {
        this._fail(generation)
        return
      }
      const timestamp = String(Date.now())
      this.pendingPing = timestamp
      try {
        socket.send(JSON.stringify({ type: 'ping', data: { t: timestamp } }))
      } catch {
        this._fail(generation)
        return
      }
      this.pongTimer = setTimeout(() => this._fail(generation), PONG_TIMEOUT_MS)
    }
    ping()
    this.pingTimer = setInterval(ping, intervalSec * 1000)
  }

  _onClose(generation, code) {
    if (!this._isCurrent(generation)) return
    if (code === 4001) {
      this.running = false
      this.generation++
      this._cancelTimers()
      this.socket = null
      this._notifyConnection(false)
      this.handlers = null
      return
    }
    this._fail(generation)
  }

  _fail(generation) {
    if (!this._isCurrent(generation)) return
    this.generation++ // invalidate close/error callbacks before closing the old socket
    this._cancelTimers()
    this._closeStaleSocket()
    this.pendingPing = null
    this._notifyConnection(false)
    this._scheduleReconnect()
  }

  _scheduleReconnect(delayOverride = null) {
    if (!this.running || this.reconnectTimer !== null) return
    this._cancelConnectionTimers()
    let delay = delayOverride
    if (delay === null) {
      this.attempt++
      const base = Math.min(MAX_BACKOFF_MS, 1000 * (2 ** Math.min(this.attempt - 1, 5)))
      delay = base + Math.round(base * 0.2 * this.random())
    }
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      void this._connect()
    }, delay)
  }

  _closeStaleSocket() {
    const socket = this.socket
    this.socket = null
    if (!socket) return
    socket.onclose = null
    socket.onerror = null
    try { socket.close(1000, 'reconnecting') } catch { /* already closed */ }
  }

  _cancelConnectionTimers() {
    clearTimeout(this.readyTimer)
    clearTimeout(this.pongTimer)
    clearInterval(this.pingTimer)
    clearTimeout(this.stableTimer)
    this.readyTimer = null
    this.pongTimer = null
    this.pingTimer = null
    this.stableTimer = null
    this.pendingPing = null
  }

  _cancelTimers() {
    this._cancelConnectionTimers()
    clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
  }

  _isCurrent(generation) {
    return this.running && generation === this.generation
  }

  _notifyConnection(connected) {
    if (this.connected === connected) return
    this.connected = connected
    this.handlers?.onConnectionChange?.(connected)
  }
}
