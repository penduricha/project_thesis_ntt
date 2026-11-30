// Keep the experimental migration opt-in until coordinated rollout is verified.
import { TRANSACTIONAL_AUTH } from '../config.js'
import * as legacy from './authStoreLegacy.js'
import * as transactional from './transactionalAuthStore.js'
const selected = TRANSACTIONAL_AUTH ? transactional : legacy
export const auth = selected.auth
export const login = selected.login
export const logout = selected.logout
export const loadMe = selected.loadMe
export const bootstrapAuth = selected.bootstrapAuth
