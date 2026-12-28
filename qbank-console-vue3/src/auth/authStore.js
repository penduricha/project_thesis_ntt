// The production web app uses the cookie-only store. IndexedDB-token and legacy
// storage implementations remain only as isolated migration/test artifacts and
// are never imported into the application bundle.
import * as cookie from './authStoreLegacy.js'

export const auth = cookie.auth
export const login = cookie.login
export const logout = cookie.logout
export const loadMe = cookie.loadMe
export const bootstrapAuth = cookie.bootstrapAuth
