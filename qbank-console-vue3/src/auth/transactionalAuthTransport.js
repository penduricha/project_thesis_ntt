// Spring HTTP adapter for TransactionalAuthCoordinator; real backend
// integration/rollout is not yet validated. Protocol header is not security.
import axios from 'axios'
import { API_BASE, REQUEST_TIMEOUT_MS } from '../config.js'

function serviceError(code) {
  const error = new Error(code)
  error.code = code
  return error
}

export function createTransactionalAuthTransport(client = axios.create({
  baseURL: API_BASE,
  timeout: REQUEST_TIMEOUT_MS,
  headers: { 'Content-Type': 'application/json' },
})) {
  return {
    async login(credentials, { signal } = {}) {
      const { adminId, password, totpCode } = credentials
      const path = totpCode ? '/admin/auth/login/totp' : '/admin/auth/login'
      const body = { adminId, password, ...(totpCode ? { totpCode: String(totpCode) } : {}) }
      try {
        const response = await client.post(path, body, {
          withCredentials: true, signal, headers: { 'X-Qbank-Session-Protocol': 'idb-v1' },
        })
        if (!response.data || typeof response.data.success !== 'boolean') throw serviceError('AUTH_INVALID_RESPONSE')
        return response.data
      } catch (error) {
        if (error.response?.status === 426) throw serviceError('AUTH_CLIENT_UPGRADE_REQUIRED')
        // Login business errors can be returned as 4xx; transport and server
        // failures are not incorrect-password results. Never log Axios errors.
        const status = error.response?.status
        if (status >= 400 && status < 500 && error.response.data?.success === false) return error.response.data
        if (error.code === 'AUTH_INVALID_RESPONSE') throw error
        throw serviceError('AUTH_LOGIN_TRANSPORT_FAILED')
      }
    },
    async validate(accessToken) {
      const response = await client.post('/admin/auth/login/auto/access-token', null, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      return response.status === 200 && response.data?.success === true
    },
    async refresh(refreshToken) {
      const response = await client.post('/admin/auth/login/auto/refresh-token', null, {
        headers: { Authorization: `Bearer ${refreshToken}` },
      })
      const data = response.data?.data
      if (response.status !== 200 || !data || typeof data.accessToken !== 'string' || !data.accessToken ||
          typeof data.refreshToken !== 'string' || !data.refreshToken) throw serviceError('AUTH_INVALID_RESPONSE')
      return { accessToken: data.accessToken, refreshToken: data.refreshToken }
    },
    async logout(tokens) {
      const response = await client.post('/admin/auth/logout', {
        accessToken: tokens.accessToken, refreshToken: tokens.refreshToken,
      }, { withCredentials: true })
      return response.status === 200 && response.data?.status === 200
    },
  }
}
