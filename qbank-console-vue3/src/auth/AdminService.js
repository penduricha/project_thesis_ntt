import {AdminAccount} from "./AdminAccount.js";
import {TokenLogin} from "./TokenLogin.js";
import SpringConfigHeader from "./http.js";
import AdminStorage from "./AdminStorage.js";
import {sessionIdentity} from './sessionIdentity.js';
import {silentRefresher} from "./SilentTokenRefresher.js";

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
    if (!(value instanceof expectedClass)) throw new Error(`Invalid ${label} instance`);
}

function sessionAdminId(accessToken, returnedAdminId) {
    const identity = sessionIdentity(accessToken);
    try {
        const claims = JSON.parse(identity);
        if (Array.isArray(claims) && claims.length === 3 && claims[1] === 'WEB') return String(claims[0]);
    } catch { /* use the server's verified response field for nonstandard tokens */ }
    if (typeof returnedAdminId === 'number' && !Number.isSafeInteger(returnedAdminId)) {
        throw new Error('Unsafe account identifier');
    }
    const id = String(returnedAdminId ?? '');
    if (!/^[1-9][0-9]{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) {
        throw new Error('Invalid account identifier');
    }
    return id;
}

export class AdminService {
    constructor(
        springConfigHeader = new SpringConfigHeader(),
        adminLocalStorage = new AdminStorage(),
    ) {
        this.springConfigHeader = springConfigHeader;
        this.adminLocalStorage = adminLocalStorage;
    }

    async postDataToLoginRequest(adminAccount, signal) {
        assertInstanceOf(adminAccount, AdminAccount, 'AdminAccount');
        return this.#postWithAuthorization(ENDPOINTS.LOGIN, {
            adminId: adminAccount.getAdminId(),
            password: adminAccount.getPassword(),
        }, signal);
    }

    async postDataToLoginTotpRequest(adminAccount, totpCode, signal) {
        assertInstanceOf(adminAccount, AdminAccount, 'AdminAccount');
        return this.#postWithAuthorization(ENDPOINTS.LOGIN_TOTP, {
            adminId: adminAccount.getAdminId(),
            password: adminAccount.getPassword(),
            totpCode: String(totpCode),
        }, signal);
    }

    async postDataToLogoutRequest(tokenLogin) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');
        return this.#postWithAuthorization(ENDPOINTS.LOGOUT, {
            accessToken: tokenLogin.getAccessTokenFromStorage(),
            refreshToken: null, // the server reads the HttpOnly refresh cookie
        });
    }

    async getAdminInformationBasicRequestByAdminId(adminId, tokenLogin = new TokenLogin()) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');
        const path = `${ENDPOINTS.INFORMATION}?adminId=${encodeURIComponent(adminId)}`;
        return this.springConfigHeader.getAuthorizedAPIClient(tokenLogin).get(path);
    }

    async getAdminInformationDetailRequestByAdminId(adminId, tokenLogin = new TokenLogin()) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');
        const path = `${ENDPOINTS.INFORMATION_DETAIL}?adminId=${encodeURIComponent(adminId)}`;
        return this.springConfigHeader.getAuthorizedAPIClient(tokenLogin).get(path);
    }

    /** Validate an existing in-memory access token or bootstrap from the HttpOnly cookie. */
    async getDataToAutoLoginAccessToken(tokenLogin) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');
        const staleAccessToken = tokenLogin.getAccessTokenFromStorage();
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

    /** Rotate the HttpOnly cookie. Only the short-lived access token remains in tab memory. */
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
            // The server may already have rotated the cookie; the same key lets
            // a later retry replay safely without exposing the refresh JWT.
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
        if (data.adminId != null) this.#saveAdminId(sessionAdminId(data.accessToken, data.adminId));
        return true;
    }

    async #renewCookieSession(tokenLogin) {
        return silentRefresher.runExclusive(() => this.getDataToRenewTokens(tokenLogin));
    }

    #postWithAuthorization(path, data, signal) {
        return this.springConfigHeader.getAPIClientNoHeaders().post(path, data, {
            ...this.springConfigHeader.getAuthorization(),
            signal,
            headers: {'X-Qbank-Session-Protocol': COOKIE_PROTOCOL},
        });
    }

    async #loginWithAccessToken(accessToken) {
        if (!accessToken) return false;
        const response = await this.springConfigHeader.getAPIClientWithHeadersToken(accessToken)
            .post(ENDPOINTS.AUTO_LOGIN_ACCESS_TOKEN, null);
        if (response.status !== HTTP_OK || response.data?.success !== true) return false;
        const adminId = sessionAdminId(accessToken, response.data?.data?.adminId);
        this.#saveAdminId(adminId);
        return true;
    }

    async #renewTokensAndLogin(tokenLogin, staleAccessToken) {
        try {
            if (silentRefresher.isReady()) {
                const renewed = await silentRefresher.refreshNow(staleAccessToken, {notifyExpired: false});
                if (!renewed) return false;
                tokenLogin.getAccessTokenFromStorage(); // read the current tab-memory token
                tokenLogin.getRefreshTokenFromStorage(); // cookie-session marker only
            } else if (!(await this.#renewCookieSession(tokenLogin))) {
                return false;
            }
            return await this.#loginWithAccessToken(tokenLogin.getAccessToken());
        } catch {
            console.warn('Refresh request failed.');
            return false;
        }
    }

    #storeTokens(tokenLogin, accessToken) {
        tokenLogin.setAccessToken(accessToken);
        tokenLogin.setRefreshToken(TokenLogin.COOKIE_SESSION);
        tokenLogin.setAccessTokenToStorage(); // memory only; legacy JWT keys are deleted
        tokenLogin.setRefreshTokenToStorage(); // marker only; cookie is browser-managed
    }

    #saveAdminId(adminId) {
        this.adminLocalStorage.setAdminIdToLocalStorage(String(adminId));
    }

    #clearSession(tokenLogin) {
        tokenLogin.removeAccessTokenAndRefreshTokenFromStorage();
        try { this.adminLocalStorage.removeAdminIdFromLocalStorage(); } catch { /* storage can be disabled */ }
    }
}
