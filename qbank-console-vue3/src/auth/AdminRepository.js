import AdminStorage from "./AdminStorage.js";
import {AdminAccount} from "./AdminAccount.js";
import {TokenLogin} from "./TokenLogin.js";
import {AdminService} from "./AdminService.js";
import {LoginService} from "./LoginService.js";
import {sessionIdentity} from './sessionIdentity.js';
import {LoginResult} from "./LoginResult.js";
import {broadcastSessionChanged} from './auth-sync.js';

// Giữ nguyên giá trị chuỗi cũ vì nơi gọi có thể đang so sánh với chúng
export const REQUEST_STATUS = Object.freeze({
    OK: "OK",
    FAILED: "Failed",
    EXCEPTION: "Exception system:",
    // Thêm cho 2FA (không ảnh hưởng nơi đang so sánh với 3 giá trị cũ)
    TOTP_REQUIRED: "TotpRequired",   // mật khẩu đúng + tài khoản đã bật 2FA -> cần mã 6 số
    TOTP_INVALID: "TotpInvalid",     // mã 6 số sai / hết hạn / đã dùng
    LOCKED: "Locked",                // vượt giới hạn lượt thử
});

// Mã nghiệp vụ backend đặt trong data.code khi success = false
const LOGIN_CODE = Object.freeze({
    TOTP_REQUIRED: "TOTP_REQUIRED",
    TOTP_INVALID: "TOTP_INVALID",
    LOCKED: "LOCKED",
});

const HTTP_OK = 200;
const COOKIE_AUTH_LOCK = 'qbank-web-cookie-auth-mutation';

export default class AdminRepository {
    constructor(
        adminService = new AdminService(),
        loginService = new LoginService(),
        adminLocalStorage = new AdminStorage(),
    ) {
        this.adminService = adminService;
        this.loginService = loginService;
        this.adminLocalStorage = adminLocalStorage;
    }

    // ---------- Public API ----------

    /**
     * Giữ lại để các nơi cũ vẫn chạy: chỉ trả chuỗi trạng thái.
     */
    async getResponseFromLoginRequest(adminId, password, totpCode = null) {
        const result = await this.getLoginResult(adminId, password, totpCode);
        return result.getStatus();
    }

    /**
     * Đăng nhập 1 hoặc 2 bước:
     *  - Bước 1, POST /auth/login (totpCode = null): chưa bật 2FA -> OK; đã bật 2FA -> TOTP_REQUIRED.
     *  - Bước 2, POST /auth/login/totp (kèm totpCode): OK, TOTP_INVALID hoặc LOCKED.
     * @returns {Promise<LoginResult>}
     */
    async getLoginResult(adminId, password, totpCode = null, { signal } = {}) {
        const login = () => this.#getLoginResultUnlocked(adminId, password, totpCode, {signal});
        const locks = globalThis.navigator?.locks;
        if (typeof locks?.request !== 'function') {
            // Login replaces a browser-wide HttpOnly cookie. Without a cross-tab
            // mutex it can race refresh/logout and install an unusable session.
            return new LoginResult(REQUEST_STATUS.EXCEPTION);
        }
        return locks.request(COOKIE_AUTH_LOCK, login);
    }

    async #getLoginResultUnlocked(adminId, password, totpCode, {signal} = {}) {
        if (signal?.aborted) return new LoginResult(REQUEST_STATUS.EXCEPTION);
        const adminAccount = new AdminAccount(adminId, password);

        try {
            // Có mã 6 số thì gọi bước 2 (/auth/login/totp), chưa có thì gọi bước 1 (/auth/login)
            const response = totpCode
                ? await this.adminService.postDataToLoginTotpRequest(adminAccount, totpCode, signal)
                : await this.adminService.postDataToLoginRequest(adminAccount, signal);
            // A timeout or unmounted login screen must not install a late session,
            // even if the transport ignored cancellation and storage is unchanged.
            if (signal?.aborted) return new LoginResult(REQUEST_STATUS.EXCEPTION);
            return this.#toLoginResult(adminAccount, response.data);
        } catch (error) {
            // Nếu backend trả 401/429 kèm body nghiệp vụ thì axios sẽ ném lỗi; vẫn đọc body đó.
            // 5xx is a service failure, not a credential rejection even when a proxy or
            // server returns a JSON body with success=false.
            if ((error.response?.status ?? 0) >= 500) {
                return new LoginResult(REQUEST_STATUS.EXCEPTION);
            }
            const body = error.response?.data;
            if (body && typeof body === "object" && body.success === false) {
                return this.#toLoginResult(adminAccount, body);
            }
            console.warn('Authentication request failed.');
            return new LoginResult(REQUEST_STATUS.EXCEPTION);
        }
    }

    async getResponseFromLogoutRequest() {
        try {
            const tokenLogin = new TokenLogin();
            const response = await this.adminService.postDataToLogoutRequest(tokenLogin);

            if (response.data.status !== HTTP_OK) {
                return REQUEST_STATUS.FAILED;
            }

            // Local cleanup belongs to authStore, which checks the initiating session.
            return REQUEST_STATUS.OK;
        } catch (error) {
            console.warn('Authentication request failed.');
            return REQUEST_STATUS.EXCEPTION;
        }
    }

    /**
     * @returns {Promise<Object|null>} thông tin admin, hoặc null nếu chưa đăng nhập / không lấy được
     */
    async getAdminInformationBasicByAdminId() {
        // Auto login PHẢI chạy trước: nó có thể ghi adminId mới vào localStorage
        const isAutoLoggedIn = await this.loginService.getStatusAutoLogin();
        const adminId = this.adminLocalStorage.getAdminIdToLocalStorage();

        if (!isAutoLoggedIn || !adminId) {
            return null;
        }

        const response = await this.adminService.getAdminInformationBasicRequestByAdminId(adminId, new TokenLogin());
        return response?.data?.data ?? null;
    }

    async getAdminInformationDetailByAdminId() {
        // Auto login PHẢI chạy trước: nó có thể ghi adminId mới vào localStorage
        const isAutoLoggedIn = await this.loginService.getStatusAutoLogin();
        const adminId = this.adminLocalStorage.getAdminIdToLocalStorage();

        if (!isAutoLoggedIn || !adminId) {
            throw new Error('Phiên đăng nhập không hợp lệ.');
        }

        const response = await this.adminService.getAdminInformationDetailRequestByAdminId(adminId, new TokenLogin());
        const detail = response?.data?.data;
        if (!detail || typeof detail !== 'object' || Object.keys(detail).length === 0) {
            throw new Error('Không có dữ liệu chi tiết quản trị viên.');
        }
        return detail;
    }

    // ---------- Private helpers ----------

    #toLoginResult(adminAccount, body) {
        const {success, data} = body;

        if (success) {
            if (typeof data?.accessToken !== 'string' || !data.accessToken ||
                data.cookieSession !== true || Object.hasOwn(data, 'refreshToken')) {
                return new LoginResult(REQUEST_STATUS.EXCEPTION);
            }
            const identity = sessionIdentity(data.accessToken);
            this.#saveLoginSession(adminAccount, data.accessToken);
            return new LoginResult(REQUEST_STATUS.OK, 0, identity);
        }

        switch (data?.code) {
            case LOGIN_CODE.TOTP_REQUIRED:
                return new LoginResult(REQUEST_STATUS.TOTP_REQUIRED);
            case LOGIN_CODE.TOTP_INVALID:
                return new LoginResult(REQUEST_STATUS.TOTP_INVALID);
            case LOGIN_CODE.LOCKED:
                return new LoginResult(REQUEST_STATUS.LOCKED, Number(data.retryAfterSeconds) || 0);
            default:
                return new LoginResult(REQUEST_STATUS.FAILED); // sai mã quản trị viên / mật khẩu
        }
    }

    #saveLoginSession(adminAccount, accessToken) {
        const tokenLogin = new TokenLogin(String(accessToken), TokenLogin.COOKIE_SESSION);
        tokenLogin.setAccessTokenToStorage(); // access token is tab-memory only
        tokenLogin.setRefreshTokenToStorage(); // HttpOnly cookie is never read by JavaScript
        this.adminLocalStorage.setAdminIdToLocalStorage(adminAccount.getAdminId());
        const identity = sessionIdentity(accessToken);
        broadcastSessionChanged(identity.startsWith('token:') ? null : identity); // never broadcast an opaque JWT fallback
    }


}
