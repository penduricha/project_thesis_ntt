/**
 * Kết quả một lần gọi đăng nhập, để component không phải đọc JSON thô.
 * status là một giá trị của REQUEST_STATUS (AdminRepository.js).
 */
export class LoginResult {
    constructor(status, retryAfterSeconds = 0, sessionIdentity = null) {
        this.status = status;
        this.retryAfterSeconds = retryAfterSeconds;
        this.sessionIdentity = sessionIdentity;
    }

    getStatus() {
        return this.status;
    }

    getSessionIdentity() {
        return this.sessionIdentity;
    }

    getRetryAfterSeconds() {
        return this.retryAfterSeconds;
    }
}