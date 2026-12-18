import {TokenLogin} from "./TokenLogin.js";
import SpringConfigHeader from "./http.js";
import { TRANSACTIONAL_AUTH } from '../config.js';
import { readSession } from './transactionalRuntime.js';

// Khớp các controller Spring Boot: EnrollSessionControllerWeb, EnrollmentController + TwoFaWebSocketTicketController.
// (Tiền tố /web do baseURL của SpringConfigHeader đã gắn, giống đường dẫn ENROLLMENT đang chạy được.)
const ENDPOINTS = Object.freeze({
    ENROLLMENT: '/admin/2fa/enrollment',                    // POST sinh khóa | DELETE xóa khóa ở Redis
    ACTIVATE: '/admin/2fa/enrollment/activate',             // POST ghi MariaDB, chờ mobile xác nhận
    RECONCILE: '/admin/2fa/enrollment/reconcile',
    PENDING: '/admin/2fa/enrollment/pending',               // DELETE hủy phần chờ xác nhận
    STATUS: '/admin/2fa/status',                            // GET trạng thái 2FA
    EVENTS_WS_TICKET: '/admin/2fa/events/ws-ticket',        // POST xin vé một lần cho WebSocket sự kiện 2FA
});

function assertInstanceOf(value, expectedClass, label) {
    if (TRANSACTIONAL_AUTH && typeof value === 'string' && value) return;
    if (TRANSACTIONAL_AUTH || !(value instanceof expectedClass)) {
        throw new Error(`Invalid ${label} instance`);
    }
}

export class EnrollmentService {
    constructor(springConfigHeader = new SpringConfigHeader()) {
        this.springConfigHeader = springConfigHeader;
    }

    // ---------- Public API ----------

    /**
     * Mở modal: xin server sinh khóa Base32 mới và lưu Redis 5 phút.
     *
     * @param {TokenLogin} tokenLogin
     * @param {number} [periodSeconds] chu kỳ đổi mã 15 | 30 | 45 | 60 (bỏ trống thì server dùng 30)
     * @returns {Promise<import('axios').AxiosResponse|null>}
     *   - Thành công: HTTP 201, response.data =
     *       { success: true, message, data: { secretKey, periodSeconds, expiresInSeconds } }
     *   - Server từ chối (400, 401, 409...): trả về error.response để Repository đọc status / message.
     *   - Không gọi được server (mất mạng...): null.
     */
    async postDataToStartEnrollmentRequest(tokenLogin, periodSeconds) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');

        try {
            return await this.#getAuthorizedClient(tokenLogin)
                .post(ENDPOINTS.ENROLLMENT, {periodSeconds});
        } catch (error) {
            // Không window.location.reload() ở đây: axios ném lỗi cho cả 401 / 409 (lỗi nghiệp vụ bình thường),
            // reload sẽ làm mất thông báo lỗi và nháy trang. Repository đã đổi mã lỗi thành câu báo cho người dùng.
            console.warn('Start enrollment error: request failed.');
            return error.response ?? null;
        }
    }

    /**
     * Đóng modal / rời trang trong khi vẫn dùng app: xóa khóa đang chờ trên Redis.
     * Gọi nhiều lần vẫn an toàn (server luôn trả 200 nếu token hợp lệ).
     *
     * @returns {Promise<import('axios').AxiosResponse|null>} response.data.data.deleted = true | false
     */
    async deleteDataToCancelEnrollmentRequest(tokenLogin, generation) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');

        try {
            return await this.#getAuthorizedClient(tokenLogin).delete(ENDPOINTS.ENROLLMENT, {params: {generation}});
        } catch (error) {
            console.warn('Cancel enrollment error: request failed.');
            return error.response ?? null;
        }
    }

    /**
     * Bấm "Kích hoạt" trong modal: ghi khóa xuống MariaDB ở trạng thái CHỜ XÁC NHẬN
     * (totp_enabled vẫn false).
     *
     * @param {number} [periodSeconds] chu kỳ admin đang chọn trong ô "Tần suất đổi mã"
     * @returns {Promise<import('axios').AxiosResponse|null>}
     *   HTTP 201: data = { success, message, data: { credentialId, periodSeconds, expiresInSeconds } }
     *   400 / 401 / 409 (đã bật 2FA) / 410 (khóa chờ hết hạn 5 phút) -> error.response; mất mạng -> null
     */
    async postDataToActivateEnrollmentRequest(tokenLogin, periodSeconds, generation) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');

        try {
            return await this.#getAuthorizedClient(tokenLogin)
                .post(ENDPOINTS.ACTIVATE, {periodSeconds, generation});
        } catch (error) {
            console.warn('Activate enrollment error: request failed.');
            return error.response ?? null;
        }
    }

    async postReconcileEnrollmentRequest(tokenLogin, generation) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');
        try {
            return await this.#getAuthorizedClient(tokenLogin).post(ENDPOINTS.RECONCILE, {generation});
        } catch (error) {
            // Do not log the request/credentials. Keep the local marker for retry.
            return error.response ?? null;
        }
    }

    /**
     * Trang thông tin: hỏi trạng thái 2FA (chưa cài / chờ xác nhận / đã bật). Cũng dùng để polling.
     * @returns {Promise<import('axios').AxiosResponse|null>}
     *   HTTP 200: data.data = { totpEnabled, pending, expiresInSeconds, periodSeconds }
     */
    async getDataTwoFaStatusRequest(tokenLogin) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');

        try {
            return await this.#getAuthorizedClient(tokenLogin).get(ENDPOINTS.STATUS);
        } catch (error) {
            console.warn('Get 2FA status error: request failed.');
            return error.response ?? null;
        }
    }

    /** Obtain a short-lived one-use ticket; the browser cannot attach Authorization to a WebSocket handshake. */
    async postDataToIssueTwoFaWsTicket(tokenLogin) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');
        try {
            return await this.#getAuthorizedClient(tokenLogin).post(ENDPOINTS.EVENTS_WS_TICKET, null);
        } catch (error) {
            // Do not log the response/request: the token-bearing Axios config is sensitive.
            return error.response ?? null;
        }
    }

    /**
     * "Hủy và cài lại" hoặc hết 10 phút chờ: xóa phần đã ghi MariaDB nhưng chưa được mobile xác nhận.
     * Không đụng 2FA đã bật. Luôn 200 nếu token hợp lệ.
     */
    async deleteDataToCancelPendingRequest(tokenLogin, credentialId) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');

        try {
            return await this.#getAuthorizedClient(tokenLogin).delete(ENDPOINTS.PENDING, {params: {credentialId}});
        } catch (error) {
            console.warn('Cancel pending enrollment error: request failed.');
            return error.response ?? null;
        }
    }

    /**
     * Dùng cho sự kiện tắt tab / đóng trình duyệt (pagehide, beforeunload).
     * Axios (XHR) hay bị trình duyệt hủy lúc trang đang đóng, nên dùng fetch + keepalive
     * để yêu cầu vẫn được gửi đi. Không chờ kết quả, không báo lỗi: nếu lỡ không tới
     * được server thì Redis vẫn tự xóa khóa sau 5 phút (TTL).
     */
    deleteDataToCancelEnrollmentOnPageHide(tokenLogin, generation) {
        assertInstanceOf(tokenLogin, TokenLogin, 'TokenLogin');
        if (TRANSACTIONAL_AUTH) {
            // Page shutdown may interrupt the IndexedDB read. Never use a stale
            // cached bearer; server TTL is the fallback if this cannot finish.
            void (async () => {
                try {
                    const session = await readSession(tokenLogin);
                    const baseUrl = this.springConfigHeader.getAPIClientNoHeaders().defaults.baseURL ?? '';
                    await fetch(`${baseUrl}${ENDPOINTS.ENROLLMENT}?generation=${encodeURIComponent(generation)}`, {
                        method: 'DELETE', headers: {Authorization: `Bearer ${session.accessToken}`}, keepalive: true,
                    });
                } catch { /* best effort only */ }
            })();
            return;
        }

        const accessToken = tokenLogin.getAccessTokenFromStorage();
        if (!accessToken) {
            return;
        }

        const baseUrl = this.springConfigHeader.getAPIClientNoHeaders().defaults.baseURL ?? '';
        fetch(`${baseUrl}${ENDPOINTS.ENROLLMENT}?generation=${encodeURIComponent(generation)}`, {
            method: 'DELETE',
            headers: {Authorization: `Bearer ${accessToken}`},
            keepalive: true,
        }).catch(() => {
            // best-effort: bỏ qua lỗi, đã có TTL dự phòng
        });
    }

    // Client gắn "Authorization: Bearer <access token mới nhất trong storage>" ở MỖI request,
    // tự làm mới ngầm khi token sắp / đã hết hạn và tự gửi lại một lần khi gặp 401.
    #getAuthorizedClient(tokenLogin) {
        return this.springConfigHeader.getAuthorizedAPIClient(tokenLogin);
    }
}