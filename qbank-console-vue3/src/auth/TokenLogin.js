/**
 * Page-memory only WEB auth state. The server keeps the refresh JWT in an
 * HttpOnly/Secure/SameSite cookie; this module never reads or persists it.
 */
const LEGACY_ACCESS_KEY = 'accessToken'
const LEGACY_REFRESH_KEY = 'refreshToken'
const COOKIE_SESSION_MARKER = 'cookie-v1'
const LEGACY_SESSION_DATABASE = 'qbank-auth-transactional-v1'

let sharedAccessToken = ''
let hasCookieSession = false
let legacyDatabaseDeletionStarted = false

export function purgeLegacyAuthStorage() {
  try {
    globalThis.localStorage?.removeItem(LEGACY_ACCESS_KEY)
    globalThis.localStorage?.removeItem(LEGACY_REFRESH_KEY)
  } catch { /* storage can be unavailable in private/restricted contexts */ }

  if (legacyDatabaseDeletionStarted) return
  legacyDatabaseDeletionStarted = true
  try {
    // Do not read or migrate old IDB token records. Remove the former token DB;
    // if an old tab blocks deletion, the cookie-only server gate rejects it.
    globalThis.indexedDB?.deleteDatabase(LEGACY_SESSION_DATABASE)
  } catch { /* no IndexedDB or browser disallows deletion */ }
}

purgeLegacyAuthStorage()

export class TokenLogin {
  static COOKIE_SESSION = COOKIE_SESSION_MARKER

  constructor(accessToken = undefined, refreshToken = undefined) {
    if (accessToken !== undefined) this.setAccessToken(accessToken)
    if (refreshToken !== undefined) this.setRefreshToken(refreshToken)
    purgeLegacyAuthStorage()
  }

  getAccessToken() {
    return sharedAccessToken
  }

  setAccessToken(value) {
    sharedAccessToken = value == null ? '' : String(value).trim()
  }

  getRefreshToken() {
    return hasCookieSession ? COOKIE_SESSION_MARKER : ''
  }

  setRefreshToken(value) {
    // Compatibility marker only; never retain a refresh JWT in a JS object.
    hasCookieSession = value != null && String(value).trim() !== ''
  }

  setAccessTokenToStorage() {
    purgeLegacyAuthStorage()
  }

  getAccessTokenFromStorage() {
    purgeLegacyAuthStorage()
    return sharedAccessToken || null
  }

  setRefreshTokenToStorage() {
    purgeLegacyAuthStorage()
  }

  getRefreshTokenFromStorage() {
    purgeLegacyAuthStorage()
    return hasCookieSession ? COOKIE_SESSION_MARKER : null
  }

  removeAccessTokenAndRefreshTokenFromStorage() {
    sharedAccessToken = ''
    hasCookieSession = false
    purgeLegacyAuthStorage()
  }

  toString() {
    return `TokenLogin [configured=${Boolean(sharedAccessToken || hasCookieSession)}]`
  }
}
