import {AdminAccount} from "@/model/AdminAccount.js";
import {TokenLogin} from "@/model/TokenLogin.js";
import SpringConfigHeader from "@/services/spring/SpringConfigHeader.js";
import AdminStorage from "@/local_storage/AdminStorage.js";
import {silentRefresher} from "@/services/auth/SilentTokenRefresher.js";

const ENDPOINTS = Object.freeze({
    LOGIN: '/admin/auth/login',
    LOGIN_TOTP: '/admin/auth/login/totp',
    LOGOUT: '/admin/auth/logout',
    INFORMATION: '/admin/information/basic',
    INFORMATION_DETAIL: '/admin/information/detail',
    AUTO_LOGIN_ACCESS_TOKEN: '/admin/auth/login/auto/access-token',
    AUTO_LOGIN_REFRESH_TOKEN: '/admin/auth/login/auto/refresh-token',
});

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const COOKIE_PROTOCOL = 'cookie-v1';
const REFRESH_REQUEST_ID_KEY = 'qbank.auth.refreshRequestId';
const REQUEST_ID_PATTERN = /^[0-9a-f]{64}$/;
let volatileRefreshRequestId = null;

function newRefreshRequestId() {
    const crypto = globalThis.crypto;
    if (typeof crypto?.getRandomValues !== 'function') {
        throw new Error('Secure random source is required for cookie refresh');
    }
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
}

function refreshRequestId() {
    try {
        const storage = globalThis.localStorage;
        const current = storage.getItem(REFRESH_REQUEST_ID_KEY);
        if (REQUEST_ID_PATTERN.test(current || '')) return current;
        const next = newRefreshRequestId();
        storage.setItem(REFRESH_REQUEST_ID_KEY, next); // 256-bit non-secret key shared across tabs for replay recovery
        volatileRefreshRequestId = next;
        return next;
    } catch {
        // Without shared storage, Web Locks must serialize all cookie rotations;
        // otherwise two tabs could submit the same cookie under different IDs.
        if (!globalThis.navigator?.locks) {
            throw new Error('Shared storage or Web Locks is required for safe cookie refresh');
        }
        volatileRefreshRequestId ||= newRefreshRequestId();
        return volatileRefreshRequestId;
    }
}

function retryDelayMs(error, attempt) {
    const headers = error?.response?.headers;
    const raw = headers?.get?.('retry-after') ?? headers?.['retry-after'] ?? headers?.['Retry-After'];
    const seconds = Number(raw);
    if (Number.isFinite(seconds) && seconds > 0) return Math.min(10_000, Math.max(1_000, Math.ceil(seconds * 1_000)));
    return [250, 750, 1_500][Math.min(attempt, 2)];
}

function assertInstanceOf(value, expectedClass, label) {
    if (!(value instanceof expectedClass)) {
        throw new Error(`Invalid ${label} instance`);
    }
}

export class AdminService {
    constructor(
        springConfigHeader = new SpringConfigHeader(),
        adminLocalStorage = new AdminStorage(),
    ) {
        this.springConfigHeader = springConfigHeader;
        this.adminLocalStorage = adminLocalStorage;
    }

    // ---------- Public API ----------

    /** Bước 1: chỉ mã quản trị viên + mật khẩu. */
    async postDataToLoginRequest(adminAccount) {
        assertInstanceOf(adminAccount, AdminAccount, 'AdminAccount');

        return this.#postWithAuthorization(ENDPOINTS.LOGIN, {
            adminId: adminAccount.getAdminId(),
            password: adminAccount.getPassword(),
        });
    }

    /**
     * Bước 2 (khi bước 1 báo TOTP_REQUIRED): gửi lại kèm mã 6 số từ app Authenticator.
     * @param {AdminAccount} adminAccount
     * @param {string} totpCode
     */
    async postDataToLoginTotpRequest(adminAccount, totpCode) {
        assertInstanceOf(adminAccount, AdminAccount, 'AdminAccount');

        return this.#postWithAuthorization(ENDPOINTS.LOGIN_TOTP, {
            adminId: adminAccount.getAdminId(),
            password: adminAccount.getPassword(),
            totpCode: String(totpCode),
        });
    }

    async postDataToLogoutRequest(tokenLogin) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');

        return this.#postWithAuthorization(ENDPOINTS.LOGOUT, {
            accessToken: tokenLogin.getAccessTokenFromStorage(),
            refreshToken: null, // server reads the HttpOnly refresh cookie
        });
    }

    async getAdminInformationBasicRequestByAdminId(adminId, tokenLogin = new TokenLogin()) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');
        const path = `${ENDPOINTS.INFORMATION}?adminId=${encodeURIComponent(adminId)}`;
        return this.springConfigHeader
            .getAuthorizedAPIClient(tokenLogin)
            .get(path);
    }

    async getAdminInformationDetailRequestByAdminId(adminId, tokenLogin = new TokenLogin()) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');
        const path = `${ENDPOINTS.INFORMATION_DETAIL}?adminId=${encodeURIComponent(adminId)}`;
        return this.springConfigHeader
            .getAuthorizedAPIClient(tokenLogin)
            .get(path);
    }

    /**
     * Tự động đăng nhập bằng access token.
     * Nếu access token hết hạn (401) thì thử làm mới token rồi đăng nhập lại.
     * @returns {Promise<boolean>} true nếu đăng nhập thành công
     */
    async getDataToAutoLoginAccessToken(tokenLogin) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');

        const staleAccessToken = tokenLogin.getAccessToken();
        if (!staleAccessToken) {
            try {
                if (!(await this.#renewCookieSession(tokenLogin))) return false;
                return await this.#loginWithAccessToken(tokenLogin.getAccessToken());
            } catch {
                return false;
            }
        }
        try {
            return await this.#loginWithAccessToken(staleAccessToken);
        } catch (error) {
            if (error.response?.status !== HTTP_UNAUTHORIZED) {
                console.warn('Auto login request failed.');
                return false;
            }
        }
        return this.#renewTokensAndLogin(tokenLogin, staleAccessToken);
    }

    /**
     * Rotate the HttpOnly refresh cookie and keep only the short-lived access token in memory.
     *
     * Server xoay vòng refresh token (token cũ bị xóa ngay), nên hai lần đổi song song bằng cùng một refresh
     * token thì lần sau chắc chắn bị từ chối. Vì vậy ngoài SilentTokenRefresher (đã có single-flight + Web Locks)
     * không nơi nào được gọi hàm này trực tiếp; cần làm mới thì gọi silentRefresher.refreshNow().
     *
     * @param {TokenLogin} tokenLogin tab-local in-memory access-token holder
     * @returns {Promise<boolean>} true = đã lưu cặp token mới;
     *   false = server từ chối refresh token (hết hạn / bị thu hồi): phiên đã bị xóa, phải đăng nhập lại
     * @throws lỗi mạng / server: giữ nguyên cookie session để nơi gọi thử lại cùng idempotency key
     */
    async getDataToRenewTokens(tokenLogin) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');
        const requestId = refreshRequestId();
        let response;
        let lastError;
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                response = await this.springConfigHeader.getAPIClientNoHeaders()
                    .post(ENDPOINTS.AUTO_LOGIN_REFRESH_TOKEN, null, {
                        withCredentials: true,
                        headers: {
                            'X-Qbank-Session-Protocol': COOKIE_PROTOCOL,
                            'Idempotency-Key': requestId,
                        },
                    });
                break;
            } catch (error) {
                if (error.response?.status === HTTP_UNAUTHORIZED) {
                    this.#clearSession(tokenLogin);
                    return false;
                }
                lastError = error;
                const status = error.response?.status;
                const retryable = !error.response || status === 429 || status >= 500;
                if (!retryable || attempt === 2) break;
                await new Promise(resolve => setTimeout(resolve, retryDelayMs(error, attempt)));
            }
        }
        if (!response) {
            const uncertain = new Error('Refresh response requires reconciliation');
            uncertain.code = 'AUTH_REFRESH_UNCERTAIN';
            if (lastError?.response?.status === HTTP_UNAUTHORIZED) return false;
            throw uncertain;
        }

        const data = response?.data?.data;
        if (response?.status !== HTTP_OK || typeof data?.accessToken !== 'string' ||
            !data.accessToken || data.cookieSession !== true || Object.hasOwn(data, 'refreshToken')) {
            const uncertain = new Error('Invalid cookie refresh response; session state is unknown');
            uncertain.code = 'AUTH_REFRESH_UNCERTAIN';
            throw uncertain;
        }
        this.#storeTokens(tokenLogin, data.accessToken);
        return true;
    }

    // ---------- Private helpers ----------

    async #renewCookieSession(tokenLogin) {
        return silentRefresher.runExclusive(() => this.getDataToRenewTokens(tokenLogin));
    }

    #postWithAuthorization(path, data) {
        return this.springConfigHeader
            .getAPIClientNoHeaders()
            .post(path, data, {
                ...this.springConfigHeader.getAuthorization(),
                headers: { 'X-Qbank-Session-Protocol': COOKIE_PROTOCOL },
            });
    }

    async #loginWithAccessToken(accessToken) {
        const response = await this.springConfigHeader
            .getAPIClientWithHeadersToken(accessToken)
            .post(ENDPOINTS.AUTO_LOGIN_ACCESS_TOKEN, null);

        if (response.status !== HTTP_OK) {
            return false;
        }

        this.#saveAdminId(response.data.data.adminId);
        return true;
    }

    async #renewTokensAndLogin(tokenLogin, staleAccessToken) {
        console.warn('Access token is expired. Renewing tokens...');

        try {
            if (silentRefresher.isReady()) {
                // Đi qua bộ làm mới ngầm để mọi nơi dùng CHUNG một lần làm mới (single-flight + Web Locks,
                // tab khác đã làm mới thì dùng luôn). Nếu mỗi nơi tự đổi refresh token thì request thứ hai
                // chắc chắn bị server từ chối và người dùng bị đăng xuất oan.
                const renewed = await silentRefresher.refreshNow(staleAccessToken, {notifyExpired: false});
                if (!renewed) return false; // bị từ chối (phiên đã xóa) hoặc đang lỗi mạng (giữ phiên, sẽ tự thử lại)

                // Keep the caller's view aligned with the page-wide in-memory state.
                tokenLogin.getAccessTokenFromStorage();
                tokenLogin.getRefreshTokenFromStorage();
            } else if (!(await this.#renewCookieSession(tokenLogin))) {
                return false;
            }

            return await this.#loginWithAccessToken(tokenLogin.getAccessToken());
        } catch (error) {
            console.error('Refresh token failed:');
            return false;
        }
    }

    #storeTokens(tokenLogin, accessToken) {
        tokenLogin.setAccessToken(accessToken);
        tokenLogin.setRefreshToken(TokenLogin.COOKIE_SESSION);
        tokenLogin.setAccessTokenToStorage(); // no-op except legacy-key cleanup; access stays in memory
        tokenLogin.setRefreshTokenToStorage(); // marker only; browser manages the HttpOnly cookie
    }

    #saveAdminId(adminId) {
        this.adminLocalStorage.setAdminIdToLocalStorage(Number(adminId));
    }

    #clearSession(tokenLogin) {
        tokenLogin.removeAccessTokenAndRefreshTokenFromStorage();
        this.adminLocalStorage.removeAdminIdFromLocalStorage();
    }
}