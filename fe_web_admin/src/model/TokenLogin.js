/**
 * Web auth state is tab-memory only. The server owns the long-lived refresh
 * credential in an HttpOnly, Secure, SameSite cookie; JavaScript never reads it.
 * Legacy JWT storage keys are deleted on startup and are never imported.
 */
const LEGACY_ACCESS_KEY = 'accessToken'
const LEGACY_REFRESH_KEY = 'refreshToken'
const COOKIE_SESSION_MARKER = 'cookie-v1'

let sharedAccessToken = ''
let hasCookieSession = false

function removeLegacyCredentials() {
    try {
        globalThis.localStorage?.removeItem(LEGACY_ACCESS_KEY)
        globalThis.localStorage?.removeItem(LEGACY_REFRESH_KEY)
    } catch {
        // Storage may be disabled. The current implementation still never reads or writes it.
    }
}

removeLegacyCredentials()

export class TokenLogin {
    static COOKIE_SESSION = COOKIE_SESSION_MARKER

    /**
     * Empty instances are views over page-wide in-memory auth state. The second
     * argument is a legacy-compatible session marker only; it is never retained
     * as a token and is never written to browser storage.
     */
    constructor(accessToken = undefined, refreshToken = undefined) {
        if (accessToken !== undefined) this.setAccessToken(accessToken)
        if (refreshToken !== undefined) this.setRefreshToken(refreshToken)
        removeLegacyCredentials()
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
        // Do not retain a refresh JWT even in a JS object. This is only a hint
        // that this tab completed cookie auth; the cookie itself stays HttpOnly.
        hasCookieSession = value != null && String(value).trim() !== ''
    }

    setAccessTokenToStorage() {
        removeLegacyCredentials()
    }

    getAccessTokenFromStorage() {
        removeLegacyCredentials()
        return sharedAccessToken || null
    }

    setRefreshTokenToStorage() {
        removeLegacyCredentials()
    }

    getRefreshTokenFromStorage() {
        removeLegacyCredentials()
        return hasCookieSession ? COOKIE_SESSION_MARKER : null
    }

    removeAccessTokenAndRefreshTokenFromStorage() {
        sharedAccessToken = ''
        hasCookieSession = false
        removeLegacyCredentials()
    }

    toString() {
        return `TokenLogin [configured=${Boolean(sharedAccessToken || hasCookieSession)}]`
    }
}
