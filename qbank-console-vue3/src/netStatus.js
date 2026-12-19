/**
 * Tracks Spring reachability exclusively through a read-only WebSocket heartbeat.
 * The socket connects through API_BASE, so NGINX cannot mask a stopped Spring
 * process by continuing to serve the Vue bundle. It carries no credentials or
 * application data and is available on the login page as well as after login.
 */

import { reactive, computed } from 'vue'
import { API_BASE } from './config.js'

/** 'unknown' before the first WebSocket ready frame, then 'online' or 'offline'. */
export const net = reactive({
  status: 'unknown',
  lastErrorAt: 0,
  lastOkAt: 0,
  showRecoveryNotice: false,
})

export const isOffline = computed(() => net.status === 'offline')
export const isOnline = computed(() => net.status === 'online')

const READY_TIMEOUT_MS = 8000
const PONG_TIMEOUT_MS = 6000
const MIN_PING_INTERVAL_MS = 1000
const MAX_BACKOFF_SECONDS = 30
const RECOVERY_NOTICE_MS = 3500
const waiters = new Set()

let running = false
let generation = 0
let attempt = 0
let socket = null
let pingTimer = null
let pongTimer = null
let readyTimer = null
let reconnectTimer = null
let stableTimer = null
let recoveryNoticeTimer = null
let pendingPing = null
let lastPingAt = 0
let lastPongAt = 0
let onBrowserOnline = null
let onVisibilityChange = null

function clearRecoveryNotice() {
  clearTimeout(recoveryNoticeTimer)
  recoveryNoticeTimer = null
  net.showRecoveryNotice = false
}

function setStatus(status, timestamp = Date.now()) {
  const previousStatus = net.status
  if (status === 'online') {
    net.lastOkAt = timestamp
    if (previousStatus === 'offline') {
      clearTimeout(recoveryNoticeTimer)
      net.showRecoveryNotice = true
      recoveryNoticeTimer = setTimeout(() => {
        recoveryNoticeTimer = null
        net.showRecoveryNotice = false
      }, RECOVERY_NOTICE_MS)
    }
  }
  if (status === 'offline') {
    net.lastErrorAt = timestamp
    clearRecoveryNotice()
  } else if (status === 'unknown') {
    clearRecoveryNotice()
  }
  const changed = previousStatus !== status
  net.status = status
  if (status === 'online' || status === 'offline') settleWaiters(status === 'online')
  return changed
}

function settleWaiters(result) {
  for (const resolve of waiters) resolve(result)
  waiters.clear()
}

function waitForReconnectResult(timeoutMs = 10000) {
  return new Promise(resolve => {
    let settled = false
    const finish = result => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      waiters.delete(finish)
      resolve(result)
    }
    const timer = setTimeout(() => finish(false), timeoutMs)
    waiters.add(finish)
  })
}

function socketUrl() {
  const locationHref = globalThis.location?.href
  if (!locationHref) throw new Error('Browser location is required for Spring WebSocket monitoring')
  const endpoint = `${API_BASE.replace(/\/+$/, '')}/system/availability/ws`
  const url = new URL(endpoint, locationHref)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.toString()
}

function connect() {
  if (!running) return
  const id = ++generation
  clearConnectionTimers()
  pendingPing = null
  lastPingAt = 0
  lastPongAt = 0

  let current
  try {
    const WebSocketImpl = globalThis.WebSocket
    if (typeof WebSocketImpl !== 'function') throw new Error('WebSocket is not supported')
    current = new WebSocketImpl(socketUrl())
  } catch {
    fail(id)
    return
  }
  socket = current
  readyTimer = setTimeout(() => fail(id), READY_TIMEOUT_MS)
  current.onmessage = event => handleMessage(id, event?.data)
  current.onerror = () => fail(id)
  current.onclose = () => fail(id)
}

function handleMessage(id, raw) {
  if (!running || id !== generation || typeof raw !== 'string') return
  let frame
  try { frame = JSON.parse(raw) } catch { return }
  if (!frame || typeof frame !== 'object' || !frame.data || typeof frame.data !== 'object') return

  if (frame.type === 'ready') {
    clearTimeout(readyTimer)
    readyTimer = null
    setStatus('online')
    const interval = Math.max(5, Math.min(30, Number(frame.data.pingIntervalSec) || 12))
    sendPing(id)
    pingTimer = setInterval(() => sendPing(id), interval * 1000)
    stableTimer = setTimeout(() => {
      if (running && id === generation) attempt = 0
    }, 10000)
    return
  }
  if (frame.type === 'pong' && String(frame.data.t ?? '') === pendingPing) {
    clearTimeout(pongTimer)
    pongTimer = null
    pendingPing = null
    lastPongAt = Date.now()
    setStatus('online')
  }
}

function sendPing(id) {
  if (!running || id !== generation) return false
  // Periodic ticks, probes, and browser events share a single in-flight ping. A slow
  // pong is allowed to time out naturally; a second caller must not manufacture failure.
  if (pendingPing !== null) return false
  const current = socket
  const WebSocketImpl = globalThis.WebSocket
  if (!current || current.readyState !== (WebSocketImpl?.OPEN ?? 1)) {
    fail(id)
    return false
  }
  const now = Date.now()
  // The server allows small bursts for event-driven probes, but the client normally
  // waits at least one second between independent pings.
  if (lastPingAt > 0 && now - lastPingAt < MIN_PING_INTERVAL_MS) return false
  const timestamp = String(now)
  pendingPing = timestamp
  lastPingAt = now
  pongTimer = setTimeout(() => fail(id), PONG_TIMEOUT_MS)
  try {
    current.send(JSON.stringify({ type: 'ping', data: { t: timestamp } }))
  } catch {
    fail(id)
    return false
  }
  return true
}

function fail(id) {
  if (!running || id !== generation) return
  generation++ // Ignore close/error callbacks from this socket before tearing it down.
  clearConnectionTimers()
  const old = socket
  socket = null
  pendingPing = null
  if (old) {
    old.onclose = null
    old.onerror = null
    try { old.close(1001, 'reconnecting') } catch { /* already closed */ }
  }
  setStatus('offline')
  scheduleReconnect()
}

function scheduleReconnect() {
  if (!running || reconnectTimer !== null) return
  attempt++
  const base = Math.min(MAX_BACKOFF_SECONDS, 1 << Math.min(attempt - 1, 5))
  const delay = base * 1000 + Math.round(base * 1000 * 0.2 * Math.random())
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    connect()
  }, delay)
}

function clearConnectionTimers() {
  clearTimeout(readyTimer)
  clearTimeout(pongTimer)
  clearInterval(pingTimer)
  clearTimeout(stableTimer)
  readyTimer = null
  pongTimer = null
  pingTimer = null
  stableTimer = null
  pendingPing = null
}

function reconnectNow() {
  if (!running) return false
  clearTimeout(reconnectTimer)
  reconnectTimer = null
  generation++ // invalidate callbacks from the current socket
  clearConnectionTimers()
  const old = socket
  socket = null
  if (old) {
    old.onclose = null
    old.onerror = null
    try { old.close(1001, 'retry requested') } catch { /* already closed */ }
  }
  attempt = 0
  connect()
  return true
}

function nudgeHealthSocket() {
  if (!socket) {
    reconnectNow()
    return
  }
  const WebSocketImpl = globalThis.WebSocket
  if (socket.readyState === (WebSocketImpl?.OPEN ?? 1)) sendPing(generation)
  else if (socket.readyState === (WebSocketImpl?.CLOSED ?? 3)
    || socket.readyState === (WebSocketImpl?.CLOSING ?? 2)) reconnectNow()
}

function stopHealthCheck() {
  if (!running) return
  running = false
  generation++
  clearConnectionTimers()
  clearTimeout(reconnectTimer)
  reconnectTimer = null
  const old = socket
  socket = null
  if (old) {
    old.onclose = null
    old.onerror = null
    try { old.close(1000, 'monitor stopped') } catch { /* already closed */ }
  }
  if (onBrowserOnline) window.removeEventListener('online', onBrowserOnline)
  if (onVisibilityChange && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
  onBrowserOnline = null
  onVisibilityChange = null
  setStatus('unknown')
  settleWaiters(false)
}

/** Start the persistent WebSocket monitor. There is no HTTP health polling. */
export function startHealthCheck() {
  if (running || typeof window === 'undefined') return stopHealthCheck
  running = true
  attempt = 0
  onBrowserOnline = () => {
    if (running) nudgeHealthSocket()
  }
  onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') nudgeHealthSocket()
  }
  window.addEventListener('online', onBrowserOnline)
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange)
  connect()
  return stopHealthCheck
}

/** User retry requests a fresh WebSocket handshake and resolves on ready/pong or timeout. */
export function probe() {
  if (!running) startHealthCheck()
  if (!running) return Promise.resolve(false)
  if (net.status === 'online' && socket && socket.readyState === (globalThis.WebSocket?.OPEN ?? 1)) {
    if (pendingPing !== null) return waitForReconnectResult()
    if (lastPingAt > 0 && lastPongAt >= lastPingAt
        && Date.now() - lastPingAt < MIN_PING_INTERVAL_MS) {
      // A just-completed round-trip is fresh evidence; avoid an unnecessary burst ping.
      return Promise.resolve(true)
    }
    const promise = waitForReconnectResult()
    sendPing(generation)
    return promise
  }
  const promise = waitForReconnectResult()
  reconnectNow()
  return promise
}
