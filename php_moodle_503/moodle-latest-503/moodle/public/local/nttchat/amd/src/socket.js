// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Kết nối WebSocket dùng chung cho mọi mã JS của plugin trên một trang.
 *
 * - Xin vé một lần qua AJAX (có phiên + sesskey), mở WebSocket, gửi {"t":"auth","token":...}, chờ {"t":"ready"}.
 * - Tự nối lại với bước lùi luỹ thừa + ngẫu nhiên (1s -> 30s), nối ngay khi mạng / tab trở lại.
 * - Gửi {"t":"ping"} định kỳ và tự ngắt nếu lâu không nhận được gì (phát hiện kết nối "chết ngầm" của proxy / wifi).
 * - Chỉ NHẬN sự kiện (tin mới, đang gõ). Gửi tin vẫn đi qua AJAX của Moodle để giữ nguyên kiểm tra quyền của lõi.
 *
 * Trạng thái: 'idle' (chưa chạy) | 'off' (máy chủ tắt WebSocket) | 'connecting' | 'open' | 'retry' (đang chờ nối lại).
 *
 * @module     local_nttchat/socket
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Ajax from 'core/ajax';
import Log from 'core/log';

const BACKOFF_MIN = 1000;
const BACKOFF_MAX = 30000;

/** Mã đóng "bị thay thế": nhiều tab của cùng một người vượt giới hạn -> chờ lâu hơn để các tab không giành nhau. */
const CLOSE_REPLACED = 4409;

const listeners = {};
const statusListeners = new Set();

let socket = null;
let status = 'idle';
let attempt = 0;
let retryTimer = null;
let pingTimer = null;
let watchdog = null;
let lastReceived = 0;
let pingSeconds = 25;
let everOpen = false;
let started = false;
let stopped = false;

/**
 * @param {String} next
 */
const setStatus = (next) => {
    if (status === next) {
        return;
    }
    status = next;
    statusListeners.forEach((fn) => {
        try {
            fn(next);
        } catch (e) {
            Log.debug(`local_nttchat/socket: trình nghe trạng thái lỗi: ${e}`);
        }
    });
};

/**
 * @param {String} type
 * @param {Object} payload
 */
const emit = (type, payload) => {
    (listeners[type] || []).slice().forEach((fn) => {
        try {
            fn(payload);
        } catch (e) {
            Log.debug(`local_nttchat/socket: trình nghe '${type}' lỗi: ${e}`);
        }
    });
};

const clearTimers = () => {
    clearInterval(pingTimer);
    clearInterval(watchdog);
    pingTimer = null;
    watchdog = null;
};

/**
 * Hẹn nối lại.
 *
 * @param {Number} minimum Chờ tối thiểu (ms).
 */
const scheduleRetry = (minimum = 0) => {
    if (stopped) {
        return;
    }
    clearTimeout(retryTimer);
    const ceiling = Math.min(BACKOFF_MAX, BACKOFF_MIN * Math.pow(2, attempt));
    const delay = Math.max(minimum, ceiling * (0.5 + Math.random() * 0.5));
    attempt++;
    setStatus('retry');
    retryTimer = setTimeout(connect, delay);
};

/**
 * Xin vé rồi mở kết nối.
 */
const connect = async() => {
    if (stopped || status === 'connecting' || status === 'open') {
        return;
    }
    clearTimeout(retryTimer);
    setStatus('connecting');
    let ticket;
    try {
        // loginrequired = true, nosessionupdate = true: việc nối lại không kéo dài phiên đăng nhập.
        ticket = await Ajax.call([{methodname: 'local_nttchat_get_ws_ticket', args: {}}], true, true, true)[0];
    } catch (error) {
        const code = error && (error.errorcode || error.code);
        if (code === 'requireloginerror' || code === 'servicerequireslogin' || code === 'invalidsesskey') {
            stopped = true; // Hết phiên đăng nhập: không nối lại vô ích.
            setStatus('idle');
            return;
        }
        Log.debug(`local_nttchat/socket: không xin được vé: ${error && error.message ? error.message : error}`);
        scheduleRetry();
        return;
    }
    if (!ticket.enabled) {
        setStatus('off');
        return;
    }
    open(ticket);
};

/**
 * @param {Object} ticket {url, token}
 */
const open = (ticket) => {
    let ws;
    try {
        ws = new WebSocket(ticket.url);
    } catch (e) {
        Log.debug(`local_nttchat/socket: địa chỉ WebSocket không hợp lệ: ${e}`);
        scheduleRetry();
        return;
    }
    socket = ws;
    let ready = false;

    ws.onopen = () => {
        ws.send(JSON.stringify({t: 'auth', token: ticket.token}));
    };

    ws.onmessage = (event) => {
        lastReceived = Date.now();
        let data;
        try {
            data = JSON.parse(event.data);
        } catch (e) {
            return;
        }
        if (!data || typeof data.t !== 'string') {
            return;
        }
        if (data.t === 'ready') {
            ready = true;
            attempt = 0;
            pingSeconds = Math.max(5, Math.min(60, Number(data.ping) || 25));
            const reconnect = everOpen;
            everOpen = true;
            clearTimers();
            pingTimer = setInterval(() => {
                if (ws.readyState === WebSocket.OPEN) {
                    ws.send('{"t":"ping"}');
                }
            }, pingSeconds * 1000);
            watchdog = setInterval(() => {
                if (Date.now() - lastReceived > (pingSeconds * 2 + 5) * 1000) {
                    Log.debug('local_nttchat/socket: im lặng quá lâu, nối lại');
                    ws.close();
                }
            }, 5000);
            setStatus('open');
            emit('open', {reconnect});
            return;
        }
        if (data.t !== 'pong') {
            emit(data.t, data);
        }
    };

    ws.onclose = (event) => {
        if (socket !== ws) {
            return;
        }
        socket = null;
        clearTimers();
        const wasReady = ready;
        if (wasReady) {
            emit('close', {code: event.code});
        }
        if (stopped) {
            setStatus('idle');
            return;
        }
        // Đang chạy tốt mà bị cắt (máy chủ khởi động lại: mã 1001...) thì attempt = 0 nên lần nối lại đầu chỉ chờ
        // 0,5-1 giây; liên tiếp thất bại thì lùi dần tới 30 giây.
        scheduleRetry(event.code === CLOSE_REPLACED ? 30000 : 0);
    };

    ws.onerror = () => {
        // Chi tiết nằm ở onclose; trình duyệt không cho biết lý do lỗi mạng.
    };
};

/**
 * Nối ngay (bỏ qua thời gian chờ) khi mạng / tab trở lại.
 */
const reconnectNow = () => {
    if (!started || stopped || status === 'open' || status === 'connecting' || status === 'off') {
        return;
    }
    attempt = 0;
    clearTimeout(retryTimer);
    connect();
};

/**
 * Bắt đầu kết nối (gọi nhiều lần cũng chỉ chạy một lần).
 */
export const start = () => {
    if (started) {
        return;
    }
    started = true;
    stopped = false;
    window.addEventListener('online', reconnectNow);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
            reconnectNow();
        }
    });
    window.addEventListener('pagehide', () => {
        stopped = true;
        if (socket) {
            try {
                socket.close(1000);
            } catch (e) {
                // Bỏ qua.
            }
        }
    });
    connect();
};

/**
 * Trạng thái hiện tại.
 *
 * @returns {String}
 */
export const getStatus = () => status;

/**
 * Đăng ký nghe một loại sự kiện: 'message', 'typing', 'open' (có {reconnect}), 'close'.
 *
 * @param {String} type
 * @param {Function} fn
 * @returns {Function} Hàm huỷ đăng ký.
 */
export const on = (type, fn) => {
    (listeners[type] = listeners[type] || []).push(fn);
    return () => {
        listeners[type] = (listeners[type] || []).filter((f) => f !== fn);
    };
};

/**
 * Đăng ký nghe đổi trạng thái; gọi ngay một lần với trạng thái hiện tại.
 *
 * @param {Function} fn
 * @returns {Function} Hàm huỷ đăng ký.
 */
export const onStatus = (fn) => {
    statusListeners.add(fn);
    fn(status);
    return () => statusListeners.delete(fn);
};
