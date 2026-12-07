/**
 * Class quản lý thông tin Login Token.
 *
 * SECURITY NOTICE (CRITICAL - Issue #10):
 * Access/refresh token hiện đang được lưu trong localStorage, có thể được
 * đọc bởi JavaScript → dễ bị mộ qua XSS.
 *
 * KHUYẾN NGHỊ (bắt buộc backend phối hợp):
 *  - Backend phải đặt token qua Set-Cookie với các thuộc tính:
 *      HttpOnly, Secure, SameSite=Strict
 *  - Frontend đọc token từ cookie (document.cookie) thay vì localStorage.
 *  - Xoá hoàn toàn code localStorage sau khi backend hỗ trợ httpOnly cookie.
 *
 * Hiện tại localStorage giữ lại tạm thời để backward compatibility,
 * sẽ được xoá trong phiên bản sau khi backend đã triển khai cookie-based auth.
 */
export class TokenLogin {
    /** @type {string} */
    #accessToken;

    /** @type {string} */
    #refreshToken;

    /**
     * Khởi tạo đối tượng TokenLogin.
     * @param {string} [accessToken] - Mã access token.
     * @param {string} [refreshToken] - Mã refresh token.
     */
    constructor(accessToken = "", refreshToken = "") {
        this.#accessToken = TokenLogin.#normalize(accessToken);
        this.#refreshToken = TokenLogin.#normalize(refreshToken);
    }

    static #normalize(value) {
        if (value === null || value === undefined) {
            return "";
        }
        return String(value).trim();
    }

    // ================= GETTER & SETTER =================

    /**
     * @returns {string} Access Token.
     */
    getAccessToken() {
        return this.#accessToken;
    }

    /**
     * @returns {void}
     */
    setAccessToken(value) {
        this.#accessToken = TokenLogin.#normalize(value);
    }

    /**
     * @returns {string} Refresh Token.
     */
    getRefreshToken() {
        return this.#refreshToken;
    }

    /**
     * @returns {void}
     */
    setRefreshToken(value) {
        this.#refreshToken = TokenLogin.#normalize(value);
    }

    // ================= STORAGE METHODS (TEMPORARY - localStorage) =================
    // TODO(#10): Thay bằng httpOnly cookie khi backend hỗ trợ Set-Cookie: HttpOnly; Secure; SameSite=Strict

    /**
     * @returns {void}
     * @deprecated Dùng tạm thời, sẽ thay bằng httpOnly cookie
     */
    setAccessTokenToStorage() {
        // SECURITY: localStorage không phải là nơi an toàn cho token.
        // Chỉ giữ lại cho backward compatibility trước khi backend hỗ trợ httpOnly cookie.
        if (this.#accessToken) {
            localStorage.setItem("accessToken", this.#accessToken);
        } else {
            localStorage.removeItem("accessToken");
        }
    }

    /**
     * Lấy accessToken từ localStorage và cập nhật vào thuộc tính instance.
     * @returns {string|null} Access token từ localStorage.
     * @deprecated Dùng tạm thời, sẽ thay bằng httpOnly cookie
     */
    getAccessTokenFromStorage() {
        const token = localStorage.getItem("accessToken");
        if (token !== null) {
            this.#accessToken = token;
        }
        return token;
    }

    /**
     * @returns {void}
     * @deprecated Dùng tạm thời, sẽ thay bằng httpOnly cookie
     */
    setRefreshTokenToStorage() {
        // SECURITY: localStorage không phải là nơi an toàn cho token.
        // Chỉ giữ lại cho backward compatibility trước khi backend hỗ trợ httpOnly cookie.
        if (this.#refreshToken) {
            localStorage.setItem("refreshToken", this.#refreshToken);
        } else {
            localStorage.removeItem("refreshToken");
        }
    }

    /**
     * Lấy refreshToken từ localStorage và cập nhật vào thuộc tính instance.
     * @returns {string|null} Refresh token từ localStorage.
     * @deprecated Dùng tạm thời, sẽ thay bằng httpOnly cookie
     */
    getRefreshTokenFromStorage() {
        const token = localStorage.getItem("refreshToken");
        if (token !== null) {
            this.#refreshToken = token;
        }
        return token;
    }

    /**
     * @returns {void}
     * @deprecated Dùng tạm thời, sẽ thay bằng httpOnly cookie
     */
    removeAccessTokenAndRefreshTokenFromStorage() {
        localStorage.removeItem("accessToken");
        localStorage.removeItem("refreshToken");
    }

    // ================= TO STRING =================

    /**
     * @returns {string}
     */
    toString() {
        return "TokenLogin [configured=" + Boolean(this.#accessToken || this.#refreshToken) + "]";
    }
}
