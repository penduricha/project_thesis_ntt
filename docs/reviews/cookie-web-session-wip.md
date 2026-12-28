# WEB auth dùng HttpOnly refresh cookie — trạng thái chưa rollout

Cập nhật: 2026-12-10. Đây là ghi chú source-review, **không phải** chấp thuận triển khai.

## Hợp đồng hiện tại trong source

- `fe_web_admin` và QBank Vue giữ access JWT chỉ trong bộ nhớ tab; không đọc/ghi refresh JWT. Các key localStorage cũ `accessToken`/`refreshToken` được dọn; QBank không đọc session record IDB cũ và yêu cầu đăng nhập/bootstrap mới. Cookie được trình duyệt tự gửi.
- Cookie backend: `QBANK_WEB_REFRESH`, `HttpOnly`, `SameSite=Strict`, TTL 7 ngày, path được tạo từ context-path (`/api/web/admin/auth/` với cấu hình hiện tại). `Secure` mặc định true; Compose local HTTP override false. Production bắt buộc HTTPS và `Secure=true`.
- Login/TOTP và refresh với `X-Qbank-Session-Protocol: cookie-v1` đặt cookie và trả access token + `cookieSession`; không trả `refreshToken`. Logout đọc/xóa cookie. API nghiệp vụ tiếp tục dùng Bearer access token; MOBILE giữ hợp đồng Bearer riêng.
- `WebCookieCsrfFilter` kiểm tra `Origin` chính xác theo allowlist trên các POST auth khi có cookie hoặc `cookie-v1`; cookie SameSite là defense-in-depth, không thay Origin/CORS.
- Refresh dùng `Idempotency-Key` 64 ký tự hex (frontend tạo 256 bit ngẫu nhiên), cùng key khi retry response mất/503; backend lưu replay response mã hóa. Web Lock `qbank-web-cookie-auth-mutation` tuần tự hóa các mutation khi được hỗ trợ. Không có Web Locks, refresh chỉ chạy khi localStorage dùng được để chia sẻ cùng replay key; login/logout fail closed vì không có protocol replay an toàn cho hai thao tác này.
- Cross-tab dùng `BroadcastChannel`, có localStorage-event fallback khi API này không có; chỉ gửi `LOGOUT`/`SESSION_CHANGED` và correlation marker đã parse được từ claim. Không gửi JWT/cookie; marker không phải bằng chứng authorization.

## Gate / ranh giới rollout

`APP_AUTH_COOKIE_WEB_REQUIRED` mặc định **false** trong `application.yaml`, Compose và ví dụ env. Khi false, client `cookie-v1` vẫn nhận cookie response, nhưng login cũ không có header vẫn có thể nhận refresh JWT trong JSON và legacy WEB session vẫn được chấp nhận. Đây là compatibility mode tạm thời, không đạt mục tiêu cookie-only.

Khi bật true, WEB login không có `cookie-v1` nhận 426; `AuthSessionStore` chỉ chấp nhận WEB session marker `WEB:COOKIE1`, nên WEB session cũ bị vô hiệu. MOBILE không đổi. Chỉ bật sau bảo trì/cutover đồng bộ mọi backend instance, tất cả client được nâng cấp, xử lý tab cũ và xác nhận kế hoạch đăng nhập lại/rollback. Không rolling deploy lẫn gate true/false; rollback có thể kích hoạt lại phiên legacy. Chưa bật gate trong nhánh này.

## Cần xác minh trước rollout

1. QBank auth/security suites và build pass; `fe_web_admin` cookie contract, log/network checks và build pass. Chưa compile/chạy Spring tests với Redis/MariaDB; sandbox chưa có Java/NGINX/browser dependencies.
2. Kiểm thử browser thật trên HTTPS và reverse proxy thật: `Set-Cookie` attributes/path, `credentials: include`, CORS credentials + exact Origin, cookie không lọt ra business/mobile routes, TOTP/login/logout, reload/bootstrap, nhiều tab, mất response, replay, 401/503/429, browser không có Web Locks hoặc storage.
3. Rà soát response/error/replay races, tab cũ đang mở, request logout/login/refresh đồng thời, và kiểm tra mọi API/SSE/WebSocket/pagehide path. Không có Web Locks, refresh chỉ dựa vào replay key localStorage dùng chung; thiếu cả Web Locks lẫn localStorage thì refresh fail closed, còn login/logout luôn fail closed nếu thiếu Web Locks. Xác nhận browser support và UX reauthentication.
4. Xác nhận cookie path đúng với public NGINX routing/context path, chỉ dùng HTTPS ở production, allowlist origin chính xác, và kiểm thử CSRF từ origin không được phép. Kiểm tra mobile clients vẫn chỉ dùng Bearer.
5. Xác nhận CSP enforce/report-only bằng config check và Chromium browser test, rồi rà soát mọi legacy tab/storage, tài khoản/permission và kế hoạch thu hồi phiên trước khi bật gate.

Các module trong `qbank-console-vue3/src/auth/transactional*.js` và tài liệu `transactional-web-session-wip.md` còn lại là prototype/lịch sử IndexedDB; không dùng như mô tả active cookie runtime hoặc làm bằng chứng rollout.
