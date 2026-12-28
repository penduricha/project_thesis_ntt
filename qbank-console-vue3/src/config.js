// Cấu hình mạng cho QBank Console (ghép từ fe_web_admin/services/NetworkConfiguration.js).
// Local Vite mặc định dùng /api/web để proxy cả REST và WebSocket tới Spring Boot HTTP.
// Có thể ghi đè bằng VITE_API_BASE_URL; VITE_SPRING_* vẫn hỗ trợ cấu hình trực tiếp kiểu cũ.
const ENV = import.meta.env

function readString(key, fallback) {
  const v = String(ENV[key] ?? '').trim()
  return v === '' ? fallback : v
}
function readPrefix(key, fallback) {
  const v = readString(key, fallback)
  return (v.startsWith('/') ? v : `/${v}`).replace(/\/+$/, '')
}
function readNumber(key, fallback) {
  const v = Number.parseInt(String(ENV[key] ?? '').trim(), 10)
  return Number.isNaN(v) ? fallback : v
}

function buildBase() {
  const direct = String(ENV.VITE_API_BASE_URL ?? '').trim()
  if (ENV.PROD) {
    // Production mặc định same-origin; localhost của trình duyệt không phải server.
    if (!direct) return '/api/web'
    if (direct.startsWith('/') && !direct.startsWith('//') && !/[\\?#]/.test(direct)) {
      return direct.replace(/\/+$/, '')
    }
    let url
    try { url = new URL(direct) } catch { throw new Error('VITE_API_BASE_URL không hợp lệ') }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
      throw new Error('VITE_API_BASE_URL production phải dùng HTTPS và không chứa credentials/query')
    }
    return direct.replace(/\/+$/, '')
  }
  if (direct) return direct.replace(/\/+$/, '')
  const legacyNetworkKeys = [
    'VITE_SPRING_PROTOCOL', 'VITE_SPRING_HOST', 'VITE_SPRING_PORT', 'VITE_SPRING_API_PREFIX',
  ]
  const hasLegacyNetworkOverride = legacyNetworkKeys.some(key => String(ENV[key] ?? '').trim() !== '')
  if (!hasLegacyNetworkOverride) return '/api/web'

  const proto = readString('VITE_SPRING_PROTOCOL', 'http')
  const host = readString('VITE_SPRING_HOST', 'localhost')
  const port = readNumber('VITE_SPRING_PORT', 8080)
  const prefix = readPrefix('VITE_SPRING_API_PREFIX', '/api/web')
  return `${proto}://${host}:${port}${prefix}`
}

export const API_BASE = buildBase()
export const REQUEST_TIMEOUT_MS = readNumber('VITE_REQUEST_TIMEOUT_MS', 15000)
// Demo mode skips backend authentication and is never valid in a production build.
const demoRequested = String(ENV.VITE_DEMO_MODE ?? '').trim().toLowerCase() === 'true'
if (ENV.PROD && demoRequested) throw new Error('Demo mode must not be enabled in a production build')
export const DEMO_MODE = demoRequested
// Cookie auth is the only app mode: access JWTs stay in memory and refresh JWTs
// are HttpOnly server cookies. The old IDB/localStorage switch is intentionally
// disabled even in development; retain a false compatibility export for isolated
// migration tests only.
const requestedIdbAuth = String(ENV.VITE_TRANSACTIONAL_AUTH ?? '').trim().toLowerCase()
if (requestedIdbAuth && !['true', 'false'].includes(requestedIdbAuth)) throw new Error('Invalid VITE_TRANSACTIONAL_AUTH')
if (requestedIdbAuth === 'true') throw new Error('IndexedDB web-token auth is disabled; use HttpOnly cookie auth')
export const COOKIE_AUTH = true
export const TRANSACTIONAL_AUTH = false
