// Store xác thực dùng chung cho QBank Console (ghép từ fe_web_admin main.js + AdminRepository).
// Dùng reactive() giống store.js của qbank (không thêm Pinia để giữ nguyên kiến trúc).
import { reactive } from 'vue'
import { DEMO_MODE } from '../config.js'
import { TokenLogin } from './TokenLogin.js'
import AdminStorage from './AdminStorage.js'
import AdminRepository, { REQUEST_STATUS } from './AdminRepository.js'
import { LoginResult } from './LoginResult.js'
import { silentRefresher } from './SilentTokenRefresher.js'
import { broadcastLogout, onRemoteLogout } from './auth-sync.js'
import { ME } from '../data/account.js'
import { sessionIdentity } from './sessionIdentity.js'

const DEMO_KEY = 'qbank.demoSession'

export const auth = reactive({
  isAuthenticated: false,
  isDemo: false,
  adminId: null,
  adminName: '',
  // 'admin' | 'gv' — map từ Role ADMIN/LECTURER của backend (Admin.role).
  // Backend /information/basic hiện KHÔNG trả role, nên mặc định 'admin' và
  // giảng viên dùng "Chế độ xem theo vai trò" ở Cài đặt để xem thử (chỉ đổi UI).
  role: 'admin',
  basic: null,   // GET /information/basic -> { adminId, adminName, gender, dateOfBirthAdmin }
  detail: null,  // GET /information/detail -> { address, idCard, faculty, industry, ... }
  booted: false, // đã chạy auto-login lúc khởi động chưa
  reauthRequired: false, // refresh outcome uncertain; not proof of server-side logout
})

const tokenLogin = new TokenLogin()
const adminStorage = new AdminStorage()
const adminRepository = new AdminRepository()
let boundSession = null
let syncInstalled = false
const storedIdentity = () => sessionIdentity(localStorage.getItem('accessToken') || localStorage.getItem('refreshToken'))

// Detach this tab without touching credentials that another tab might have replaced.
function detachSession() {
  silentRefresher.stop()
  boundSession = null
  auth.isAuthenticated = false
  auth.isDemo = false
  auth.adminId = null
  auth.adminName = ''
  auth.role = 'admin'
  auth.basic = null
  auth.detail = null
}

function detachAndNavigate() {
  detachSession()
  if (location.hash !== '#/login') location.hash = '#/login'
}

function installSessionSync() {
  if (syncInstalled) return
  syncInstalled = true
  window.addEventListener('storage', event => {
    if (event.key !== 'accessToken' || !boundSession || auth.isDemo) return
    // Storage events can be delayed or delivered after another login. Compare
    // the current value, not the stale event payload.
    if (sessionIdentity(localStorage.getItem('accessToken')) !== boundSession) detachAndNavigate()
  })
  onRemoteLogout(session => {
    // A late logout message for session A must never clear a newly logged-in B.
    if (boundSession && session === boundSession) detachAndNavigate()
  })
}

function applyDemoSession() {
  auth.isDemo = true
  auth.isAuthenticated = true
  auth.adminId = ME.adminId
  auth.adminName = ME.name
  auth.role = 'admin'
  auth.basic = { adminId: ME.adminId, adminName: ME.name, gender: ME.gender, dateOfBirthAdmin: ME.dob }
  auth.detail = {
    address: ME.address, idCard: ME.idCard,
    faculty: ME.course.faculty, industry: ME.course.industry, major: ME.course.major,
    trainingSystem: ME.course.trainingSystem, typeOfTraining: ME.course.typeOfTraining,
    branch: ME.course.branch,
  }
}

function clearLocalSession() {
  silentRefresher.stop()
  try {
    tokenLogin.removeAccessTokenAndRefreshTokenFromStorage()
    adminStorage.removeAdminIdFromLocalStorage()
    localStorage.removeItem(DEMO_KEY)
    localStorage.removeItem('routerPathLocalStorage')
    sessionStorage.clear()
  } catch { /* trình duyệt chặn storage: bỏ qua */ }
  detachSession()
}


/** Đăng nhập: adminId + password + totpCode (tùy chọn). Trả về LoginResult (xem AdminRepository). */
export async function login(adminId, password, totpCode = null, { signal } = {}) {
  if (signal?.aborted) return new LoginResult(REQUEST_STATUS.EXCEPTION)
  if (DEMO_MODE) {
    if (!adminId || !password) return new LoginResult(REQUEST_STATUS.FAILED)
    localStorage.setItem(DEMO_KEY, '1')
    applyDemoSession()
    return new LoginResult(REQUEST_STATUS.OK)
  }
  const result = await adminRepository.getLoginResult(Number(adminId), String(password), totpCode || null, { signal })
  if (result.getStatus() === REQUEST_STATUS.OK) {
    const nextSession = result.getSessionIdentity()
    if (signal?.aborted) {
      // The abort can arrive between the repository saving its result and this
      // continuation. Never erase credentials installed by a different login.
      if (nextSession && storedIdentity() === nextSession) clearLocalSession()
      return new LoginResult(REQUEST_STATUS.EXCEPTION)
    }
    if (!nextSession || storedIdentity() !== nextSession) return new LoginResult(REQUEST_STATUS.EXCEPTION)
    if (boundSession && boundSession !== nextSession) detachSession()
    boundSession = nextSession
    auth.reauthRequired = false
    auth.isAuthenticated = true
    auth.isDemo = false
    auth.adminId = Number(adminId)
    silentRefresher.start()
    // The HTTP login may already have succeeded while profile loading is still
    // pending. If the screen times out/unmounts, remove only this session.
    const cancelOwnedSession = () => {
      if (boundSession !== nextSession) return
      if (storedIdentity() === nextSession) clearLocalSession()
      else detachSession() // replacement belongs to another session; do not erase it
    }
    signal?.addEventListener('abort', cancelOwnedSession, { once: true })
    try {
      await loadMe()
      if (signal?.aborted || boundSession !== nextSession || storedIdentity() !== nextSession) return new LoginResult(REQUEST_STATUS.EXCEPTION)
    } finally {
      signal?.removeEventListener('abort', cancelOwnedSession)
    }
  }
  return result
}

/** Đăng xuất thật: gọi server hủy token, dừng làm mới ngầm, báo các tab khác. */
export async function logout() {
  if (auth.isDemo) {
    clearLocalSession()
    return REQUEST_STATUS.OK
  }
  const expected = boundSession || storedIdentity()
  // A storage event may not have reached this tab yet: never send B's tokens
  // while the UI still represents session A.
  if (!expected || storedIdentity() !== expected) return REQUEST_STATUS.EXCEPTION
  const status = await adminRepository.getResponseFromLogoutRequest()
  if (!expected || storedIdentity() !== expected || (boundSession && boundSession !== expected)) {
    return REQUEST_STATUS.EXCEPTION
  }
  if (status === REQUEST_STATUS.OK) {
    // Opaque legacy tokens are never sent across BroadcastChannel.
    if (!expected.startsWith('token:')) broadcastLogout(expected)
    clearLocalSession()
  }
  return status
}

/** Tải thông tin cơ bản + chi tiết của admin đang đăng nhập. Lỗi mạng -> giữ null, không đăng xuất. */
export async function loadMe() {
  if (auth.isDemo) return
  const expected = boundSession
  const current = () => expected && boundSession === expected && storedIdentity() === expected && auth.isAuthenticated
  try {
    const basic = await adminRepository.getAdminInformationBasicByAdminId()
    if (!current()) return
    if (basic) {
      auth.basic = basic
      auth.adminId = basic.adminId ?? auth.adminId
      auth.adminName = basic.adminName ?? ''
      // Backend trả 'ADMIN' | 'LECTURER' (cột ntt_admins.role). Giao diện dùng 'admin' | 'gv'.
      // Không có trường role (backend cũ) thì giữ nguyên giá trị hiện tại — không hạ quyền
      // ngầm, tránh trường hợp giảng viên bị khoá oan khỏi màn hình họ vẫn được dùng.
      const backendRole = String(basic.role ?? '').toUpperCase()
      if (backendRole === 'ADMIN') auth.role = 'admin'
      else if (backendRole === 'LECTURER') auth.role = 'gv'
    }
  } catch (e) {
    console.warn('[auth] Không tải được thông tin cơ bản.')
  }
  if (!current()) return
  try {
    const detail = await adminRepository.getAdminInformationDetailByAdminId()
    if (current()) auth.detail = detail
  } catch (e) {
    console.warn('[auth] Không tải được thông tin chi tiết.')
  }
}

/**
 * Auto-login lúc khởi động (giống fe_web_admin main.js bootstrap):
 * có refresh token thì thử đổi access token mới. Không bao giờ throw.
 */
export async function bootstrapAuth() {
  if (DEMO_MODE && localStorage.getItem(DEMO_KEY)) {
    applyDemoSession()
    auth.booted = true
    return true
  }
  installSessionSync()
  // Cấu hình bộ làm mới ngầm (chỉ init 1 lần; start() khi đã đăng nhập)
  silentRefresher.init({
    tokenLogin,
    adminService: adminRepository.adminService,
    onRefreshUncertain: expected => {
      if (!boundSession || expected !== boundSession || storedIdentity() !== expected) return
      auth.reauthRequired = true
      detachAndNavigate()
    },
    onSessionExpired: () => {
      const current = storedIdentity()
      if (current && current !== boundSession) { detachAndNavigate(); return }
      clearLocalSession()
      if (location.hash !== '#/login') location.hash = '#/login'
    },
  })


  const accessToken = tokenLogin.getAccessTokenFromStorage()
  const refreshToken = tokenLogin.getRefreshTokenFromStorage()
  tokenLogin.setAccessToken(accessToken)
  tokenLogin.setRefreshToken(refreshToken)

  const initialIdentity = sessionIdentity(accessToken || refreshToken)
  let isLoggedIn = false
  if (refreshToken) {
    try {
      isLoggedIn = Boolean(await adminRepository.loginService.getStatusAutoLogin())
    } catch (e) {
      console.warn('[auth] Auto login failed.')
    }
  }
  isLoggedIn = Boolean(isLoggedIn && initialIdentity && storedIdentity() === initialIdentity)
  if (isLoggedIn) {
    boundSession = initialIdentity
    auth.reauthRequired = false
    auth.isAuthenticated = true
    auth.isDemo = false
    auth.adminId = adminStorage.getAdminIdToLocalStorage()
    silentRefresher.start()
    await loadMe()
  }
  auth.booted = true
  return isLoggedIn
}
