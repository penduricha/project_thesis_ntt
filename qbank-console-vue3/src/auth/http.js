// Ghép từ fe_web_admin/services/spring/SpringConfigHeader.js.
// Tạo axios client trỏ vào Spring Boot (/api/web/admin/...) + tự làm mới token ngầm.
import axios from 'axios'
import { API_BASE, REQUEST_TIMEOUT_MS, TRANSACTIONAL_AUTH } from '../config.js'
import { currentIdentity, readSession, refreshSession } from './transactionalRuntime.js'
import { silentRefresher } from './SilentTokenRefresher.js'
import { sessionIdentity, assertSession } from './sessionIdentity.js'
import { markOk, markError } from '../netStatus.js'

export default class SpringConfigHeader {
  #createClient(extraHeaders = {}) {
    const client = axios.create({
      baseURL: API_BASE,
      timeout: REQUEST_TIMEOUT_MS,
      headers: {
        'Content-Type': 'application/json',
        ...extraHeaders,
      },
    })

    // Theo dõi tình trạng kết nối ở tầng thấp nhất: MỌI client tạo ở đây đều đi qua đây,
    // nên không cần rải try/catch ở từng hàm gọi API trong repository.
    //  - markOk()    : có phản hồi HTTP (kể cả 4xx/5xx nghiệp vụ) => mạng vẫn thông.
    //  - markError() : chỉ bật cờ "mất mạng" với lỗi mạng thật hoặc 502/503/504 (xem netStatus.js).
    client.interceptors.response.use(
      (response) => {
        markOk()
        return response
      },
      (error) => {
        markError(error)
        return Promise.reject(error)
      },
    )

    return client
  }

  // Không có header xác thực (đăng nhập, API công khai)
  getAPIClientNoHeaders() {
    return this.#createClient()
  }

  // JWT access/refresh token: Authorization: Bearer <token>
  getAPIClientWithHeadersToken(token) {
    return this.#createClient({
      Authorization: `Bearer ${token}`,
    })
  }

  // Client cho API cần đăng nhập, TỰ làm mới phiên ngầm (giữ nguyên logic fe_web_admin):
  //  - Trước mỗi request: access token sắp hết hạn thì làm mới trước, gắn token mới nhất.
  //  - Server vẫn trả 401: làm mới ngầm rồi gửi lại ĐÚNG MỘT lần.
  // KHÔNG dùng cho chính API đăng nhập / làm mới token (tránh lặp vô hạn).
  getAuthorizedAPIClient(tokenLogin) {
    if (TRANSACTIONAL_AUTH) return this.#transactionalClient(tokenLogin)
    const client = this.#createClient()

    // Axios runs async request interceptors in a later microtask. Capture the
    // initiating session synchronously, before even a zero-delay account switch.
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
    client.request = (config) => originalRequest(capture(config))

    client.interceptors.request.use(async (config) => {
      const expected = Object.hasOwn(config, '__authSession') ? config.__authSession : null
      config.__authSession = expected
      assertSession(expected, tokenLogin.getAccessTokenFromStorage())
      await silentRefresher.ensureFresh(expected)
      assertSession(expected, tokenLogin.getAccessTokenFromStorage())
      const token = tokenLogin.getAccessTokenFromStorage()
      if (token) {
        config.headers.set('Authorization', `Bearer ${token}`)
      }
      return config
    })

    client.interceptors.response.use(response => {
      assertSession(response.config.__authSession, tokenLogin.getAccessTokenFromStorage())
      return response
    }, async (error) => {
      const config = error.config
      if (error.response?.status !== 401
        || !config
        || config.__authRetried
        || !silentRefresher.isReady()) {
        return Promise.reject(error)
      }
      assertSession(config.__authSession, tokenLogin.getAccessTokenFromStorage())
      config.__authRetried = true

      const sentToken = String(config.headers?.get?.('Authorization') ?? '')
        .replace(/^Bearer\s+/i, '') || null
      const refreshed = await silentRefresher.refreshNow(sentToken, { throwOnUnavailable: true, expectedSession: config.__authSession })
      assertSession(config.__authSession, tokenLogin.getAccessTokenFromStorage())
      if (!refreshed) {
        return Promise.reject(error)
      }
      return client.request(config)
    })

    return client
  }

  #transactionalClient(boundIntent) {
    const client = this.#createClient()
    // Capture intent synchronously, not in Axios's later microtask.
    const capture = (config = {}) => ({ ...config, __authSession: Object.hasOwn(config, '__authSession')
      ? config.__authSession : (typeof boundIntent === 'string' ? boundIntent : currentIdentity()) })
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
      const session = await readSession(config.__authSession, { fresh: true })
      config.headers.set('Authorization', `Bearer ${session.accessToken}`)
      return config
    })
    client.interceptors.response.use(async response => {
      await readSession(response.config.__authSession)
      return response
    }, async error => {
      const config = error.config
      if (!config) throw error
      await readSession(config.__authSession)
      if (error.response?.status !== 401 || config.__authRetried) throw error
      config.__authRetried = true
      const sent = String(config.headers?.get?.('Authorization') ?? '').replace(/^Bearer\s+/i, '') || null
      await refreshSession(config.__authSession, sent)
      return client.request(config)
    })
    return client
  }

  getAuthorization() {
    return {
      withCredentials: true,
    }
  }
}
