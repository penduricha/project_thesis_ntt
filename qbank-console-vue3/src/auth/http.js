// Axios client for the cookie-based web session. Access JWTs are held only in
// this tab's memory; refresh requests rely on the HttpOnly cookie.
import axios from 'axios'
import { API_BASE, REQUEST_TIMEOUT_MS } from '../config.js'
import { silentRefresher } from './SilentTokenRefresher.js'
import { sessionIdentity, assertSession } from './sessionIdentity.js'

export default class SpringConfigHeader {
  #createClient(extraHeaders = {}) {
    return axios.create({
      baseURL: API_BASE,
      timeout: REQUEST_TIMEOUT_MS,
      headers: {
        'Content-Type': 'application/json',
        ...extraHeaders,
      },
    })
  }

  getAPIClientNoHeaders() {
    return this.#createClient()
  }

  getAPIClientWithHeadersToken(token) {
    return this.#createClient({ Authorization: `Bearer ${token}` })
  }

  getAuthorizedAPIClient(tokenLogin) {
    const client = this.#createClient()
    // Capture the session at the call site, before Axios's asynchronous request
    // interceptor can observe a different account's in-memory token.
    const capture = (config = {}) => ({
      ...config,
      __authSession: Object.hasOwn(config, '__authSession')
        ? config.__authSession : sessionIdentity(tokenLogin.getAccessTokenFromStorage()),
    })
    for (const method of ['get', 'delete', 'head', 'options']) {
      const original = client[method].bind(client)
      client[method] = (url, config) => original(url, capture(config))
    }
    for (const method of ['post', 'put', 'patch']) {
      const original = client[method].bind(client)
      client[method] = (url, data, config) => original(url, data, capture(config))
    }
    const originalRequest = client.request.bind(client)
    client.request = config => originalRequest(capture(config))

    client.interceptors.request.use(async config => {
      const expected = config.__authSession
      assertSession(expected, tokenLogin.getAccessTokenFromStorage())
      await silentRefresher.ensureFresh(expected)
      assertSession(expected, tokenLogin.getAccessTokenFromStorage())
      const token = tokenLogin.getAccessTokenFromStorage()
      if (!token) assertSession(expected, null)
      config.headers.set('Authorization', `Bearer ${token}`)
      return config
    })

    client.interceptors.response.use(response => {
      assertSession(response.config.__authSession, tokenLogin.getAccessTokenFromStorage())
      return response
    }, async error => {
      const config = error.config
      if (error.response?.status !== 401 || !config || config.__authRetried || !silentRefresher.isReady()) {
        return Promise.reject(error)
      }
      const expected = config.__authSession
      assertSession(expected, tokenLogin.getAccessTokenFromStorage())
      config.__authRetried = true
      const sentToken = String(config.headers?.get?.('Authorization') ?? '').replace(/^Bearer\s+/i, '') || null
      const refreshed = await silentRefresher.refreshNow(sentToken, {
        throwOnUnavailable: true,
        expectedSession: expected,
      })
      assertSession(expected, tokenLogin.getAccessTokenFromStorage())
      if (!refreshed) return Promise.reject(error)
      return client.request(config)
    })
    return client
  }

  getAuthorization() {
    return { withCredentials: true }
  }
}
