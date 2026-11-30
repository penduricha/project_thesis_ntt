# Rà soát bảo mật Vue, Spring và Flutter — feature `8f92e45`

## Cập nhật sau yêu cầu vá bốn race phiên

- Đã fetch `feature/apply-ui-project-thesis`; commit mới nhất quan sát được vẫn là `8f92e45dda6f5ff2fb15f8c613b4a5ccc64006ac`, cũng là HEAD nhánh Arena. Không ghi đè các thay đổi chưa commit.
- Vue: sau 401 refresh không chắc chắn và chờ peer thất bại, tab đang gắn với đúng session được đưa về login kèm thông báo (sáu ngôn ngữ); không xóa storage chung và không nói server đã revoke. Request Axios/SSE truyền identity ban đầu tới `ensureFresh`/`refreshNow`, kiểm trước khi refresh. Mock test kiểm tra re-login, không xóa token, callback cũ không detach session mới và request A không refresh B.
- Flutter: interceptor 2FA dùng API guarded, đọc và kiểm token, admin, cached identity và generation trước khi refresh; truyền identity đã chụp vào refresh, mặc định fail-closed cho `EnrollmentAuth` chưa hỗ trợ. Thêm test cho session A/B cùng admin và retry cùng session. **Chưa có Flutter/Dart SDK để chạy analyzer/test**, nên đây là thay đổi chưa kiểm chứng runtime. Lưu/promote key vẫn chưa atomic với chuyển session/isolate.
- **Chưa giải quyết atomic commit giữa các tab:** login, logout và refresh vẫn dùng nhiều localStorage key; Web Locks hiện chỉ bao phủ refresh. `node tools/reproduce-token-commit-interleave.mjs` mô phỏng tab B ghi giữa hai lần ghi của A và xác nhận cặp access B/refresh A; script cố ý khẳng định bug, không phải security test pass hay browser thật. Cần thiết kế nguồn trạng thái phiên dùng transaction/CAS thật cho mọi writer và migration/tương thích với tab phiên bản cũ; test crash giữa các bước, hai browser context, logout/login xen kẽ và response mất. Không dùng localStorage check-then-set làm lock, không coi Node mock là xác nhận atomic. Chưa nên triển khai bản này như một bản vá hoàn chỉnh cho issue đó.
- Vue `test:login`, `test:enrollment-security`, `test:subject-crud`, `test:icon-security`, `check:syntax`, `build` pass; build còn cảnh báo chunk >500 kB. Không gỡ ADMIN-only, không deploy hay áp schema.

## Cập nhật vá bổ sung trước đó (WIP, chưa đủ điều kiện triển khai)

Các mục bên dưới ghi nhận trạng thái tại thời điểm rà soát ban đầu. Sau đó đã bổ sung:

- Vue: refresh 401 không xóa token; không đặt timer retry tự động khi kết quả xoay vòng chưa rõ. Tab thua chờ tối đa 2 giây để nhận cặp token mới từ tab thắng, rồi trả lỗi không chắc chắn nếu không nhận được. Test `node tools/check-refresh-multitab.mjs` thay reproducer: hai response đảo thứ tự, đổi phiên và cả hai 401. Các test chỉ dùng Vite/Node giả lập. Với token bị thu hồi hoặc response thành công bị mất, có thể cần đăng nhập lại; lỗi mạng, wake hoặc request về sau vẫn có thể kích hoạt refresh khác.
- **Chưa chứng minh vá triệt để race nhiều tab**: cặp token vẫn ghi hai key localStorage và kiểm tra/ghi không phải transaction xuyên tab; logout/login xen giữa kiểm tra và ghi, hoặc ngừng tab giữa hai lần ghi, vẫn cần thiết kế coordination/commit atomic và kiểm thử browser + backend. Web Locks chỉ hỗ trợ khi mọi participant dùng cùng lock; không dùng localStorage check-then-set làm lock.
- Flutter: retry các request 2FA giờ đối chiếu identity của token ban đầu, kể cả pending/confirm v1/receipt/disable; session JWT cùng `sub`, `client`, `session_id` có thể rotate, token opaque phải khớp nguyên văn. Activate kiểm tra session sau pending và trước confirm; thêm kiểm tra generation cho activate/disable và callback UI. Thêm test fake cho cùng admin đổi phiên khi 401, bao gồm v1; **chưa chạy Dart/Flutter**. Các kiểm tra generation không atomic với thao tác lưu/promote key, và chưa bao phủ mọi khoảng đua/isolate; cần test runtime và hoàn thiện trước khi coi luồng an toàn.
- Spring: giữ nguyên ADMIN-only, không tuyên bố các test scope mock là test tích hợp. Cần test Spring Security/JPA/MariaDB, pagination, ID chéo, thu hồi đồng thời và AI trước khi mở lecturer. Không áp migration.
- Chưa chuyển refresh token sang HttpOnly/BFF và chưa enforce CSP: cần thiết kế backend session, CSRF/origin, rotation/logout và kiểm thử tương thích các tài nguyên/SSE trên deployment thực. localStorage và CSP Report-Only vẫn là rủi ro, không khẳng định đã xử lý.
- Lệnh Vue `test:login`, `test:enrollment-security`, `test:subject-crud`, `test:icon-security`, `check:syntax`, `build` đều pass sau sửa; build còn cảnh báo chunk >500 kB. Không deploy hoặc áp schema production.

## Phạm vi

- Fetch `feature/apply-ui-project-thesis` tại `8f92e45dda6f5ff2fb15f8c613b4a5ccc64006ac`, fast-forward nhánh Arena lên đúng commit này; không sửa trực tiếp nhánh feature. So với `00d202b69`, feature chỉ có `dc05f1544` đổi getter thủ công trong `AdminJwtTokenProvider` thành `@Getter` Lombok. `JwtSecretGuard` gọi cùng hai getter, Gradle đã khai báo Lombok annotation processor. Theo mã nguồn không thấy thay đổi thuật toán JWT hoặc phân quyền; **chưa compile Spring để xác minh**.
- Đây là rà soát tập trung theo rủi ro, không phải audit từng dòng hay pentest. Không xét source PHP Moodle trong lượt này. Chưa chạy Flutter, Spring/JUnit, Docker, Redis/MariaDB tích hợp hoặc trình duyệt thực.
- Các phát hiện dưới đây **không phải tất cả do commit JWT mới gây ra**: đa phần có sẵn trong code được feature merge.

## P1 — ưu tiên trước khi dùng tài khoản/dữ liệu thật

### 1. Vue: hai tab không có Web Locks có thể làm mất phiên refresh — tái hiện với mock

- `qbank-console-vue3/src/auth/SilentTokenRefresher.js:121–155`: single-flight chỉ theo module/tab; nếu `navigator.locks` không có thì `runExclusive` gọi thẳng.
- `src/auth/AdminService.js:125–153`: 401 từ refresh xóa token nếu refresh token trên localStorage vẫn là token cũ. Trong khi đó backend `AdminControllerMgmtWeb.java:159–181` có thể trả 401 cho refresh token đã bị yêu cầu khác tiêu thụ.
- **Tái hiện độc lập:** hai bản module Vue dùng chung localStorage giả, không có Web Locks, cùng gửi refresh cũ. Response 401 của tab thua đến trước 200 của tab thắng: tab thua xóa token, tab thắng từ chối lưu token mới do storage đã đổi. Người dùng bị đăng xuất dù một refresh thành công. Đây là test mock các thời điểm/network, không phải test hai trình duyệt hay backend thật; không chứng minh token bị đánh cắp.
- Reproducer ban đầu đã được thay bằng `node tools/check-refresh-multitab.mjs` như mô tả ở phần cập nhật. Vẫn cần thiết kế commit an toàn xuyên tab, cũng như xử lý response mất hoặc token đã bị tiêu thụ; không dùng localStorage lock kiểu check-then-set như bảo đảm atomic.

### 2. Flutter: retry 2FA cũ có thể chạy dưới phiên mới của cùng tài khoản — phân tích mã, chưa chạy runtime

- `app_mobile/lib/features/authenticator/data/service/enrollment_service.dart:281–312`: 401 retry kiểm `expectedAdminId`; `expectedSessionId` chỉ được kiểm **nếu có**.
- Các call `pending`, `confirm` v1 và receipt dùng `_bearer(token, expectedAdminId)` mà không truyền session (`:474–479`, `:516–522`, `:580–583`, `:685–689`). Confirm-v2 truyền session riêng (`:550–558`), nhưng mặc định `TOTP_CONFIRM_V2` là false (`:261–265`).
- Kịch bản suy ra: request v1 phát từ session A bị giữ lại, cùng admin đăng nhập lại tạo session B, A trả 401; interceptor có thể thử lại request/OTP A bằng token B. Server vẫn phải kiểm token, credential và OTP của B; chưa chứng minh vượt authorization hoặc sự cố đã xảy ra.
- `activate()` cũng kiểm chủ yếu adminId giữa các bước (`:388–399`, `:425–460`), nên cần ràng buộc **toàn bộ thao tác** với session ban đầu, bao gồm confirm/disable/reconcile, UI callback và 401 retry. Test cùng admin đăng nhập lại với `Completer`/Dio fake; không chỉ test hai admin khác nhau. Sau đó test server thật, kể cả confirm-v2, mất response và thu hồi phiên.

### 3. Spring: scope lecturer còn WIP, không được nới barrier

- `SecurityConfig.java:68–78` vẫn chặn lecturer tới questions, AI, catalog, dashboard; assignment chỉ ADMIN. Mã `SubjectScope` và SQL assignment có trong repo nhưng chưa được kiểm thử Spring/JPA/MariaDB thật cho tất cả đường truy cập, phân trang, thu hồi đồng thời, isolation và AI.
- Đây là **hạn chế chức năng có chủ ý**, không phải bằng chứng lecturer đã đọc được môn khác. Không gỡ barrier cho đến khi test đầy đủ admin, lecturer được/không được giao, ID khác và concurrent revoke. Migration assignment cần kiểm trên DB test riêng trước khi áp thật.

### 4. Phiên web/2FA và triển khai còn thiếu kiểm chứng end-to-end

- Vue `TokenLogin.js:65–100` vẫn lưu access/refresh token trong localStorage; XSS nếu xảy ra có thể đọc chúng. NGINX CSP hiện Report-Only (`deploy/nginx/snippets/qbank-csp-report.conf`), không ngăn script. Không có bằng chứng XSS khai thác thực tế trong lượt này.
- Lua Redis/SQL WASM và test Node trước đây không chứng minh tính nguyên tử DB–Redis, recovery hoặc login/2FA trong Spring. Kiểm thử crash, mất response, retry/replay và logout/session replacement trước triển khai. Chưa cấu hình TLS/WSS hay xác minh môi trường production; Compose hiện là dev.
- Ưu tiên giảm XSS, đánh giá cookie `HttpOnly; Secure; SameSite`/BFF cùng CSRF, rotation và logout; không chuyển token sang cookie mà bỏ qua CSRF.

## P2 — cải thiện và xác minh bổ sung

### 5. Flutter: ghi session nhiều key không atomic

`app_mobile/lib/core/storage/auth_storage.dart:101–110,158–168`: queue chỉ trong một isolate và `_saveSession` ghi bốn key song song. Lỗi storage từng phần hoặc tiến trình bị dừng có thể để admin/token không nhất quán khi mở lại; đây là phân tích mã, chưa tái hiện trên thiết bị. `flutter_secure_storage` không đồng nghĩa nhiều lần ghi là một transaction. Thiết kế bản ghi nhất quán/versioned hoặc cơ chế phục hồi fail-closed; test fault injection, app kill và đa isolate. Server vẫn phải xác thực token, không dựa vào dữ liệu client.

### 6. Spring: trả và ghi nguyên response lỗi của AI worker

`be-web-admin/src/main/java/com/example/be_web_admin/service/qbank/AiWorkerClient.java:103–116` ghi body lỗi worker vào log và chuyển tối đa 200 ký tự cho caller; nhánh exception chung còn trả `e.getMessage()`. Nếu lỗi upstream chứa thông tin nội bộ hoặc dữ liệu nhạy cảm, thông tin có thể lọt vào log/UI. Đây là rủi ro theo mã, chưa chứng minh upstream hiện trả dữ liệu nhạy cảm. Trả lỗi chung kèm correlation ID; log status/mã an toàn, redaction và test response giả có secret.

### 7. JWT guard và origin cần kiểm tra cấu hình vận hành

`JwtSecretGuard.java:37–40` coi môi trường là dev nếu **bất kỳ** profile active là dev/test/local. Nếu vô tình bật đồng thời `prod,dev` và thiếu JWT secret, guard không bắt buộc secret và provider tạo khóa ngẫu nhiên tạm; không có bằng chứng cấu hình production thực tế như vậy. Nên fail-closed với prod và test cấu hình hỗn hợp; ephemeral key còn làm token mất hiệu lực sau restart/không chia sẻ giữa instance.

Spring HTTP CORS đã dùng danh sách chính xác, nhưng `ChatWebSocketConfig.java:32–36` và CORS worker vẫn nhận origin patterns. Kiểm tra chỉ đặt origin tin cậy, không dùng wildcard; origin không thay xác thực vé. Redis DB index không phải ranh giới bảo mật. Xem `deploy/NETWORK-SECURITY.md`.

## Thay đổi giao diện và kiểm thử

- `CourseDialog.vue`: thay ký tự × bằng SVG icon X, nút và input cùng hàng, nút giãn theo chiều cao input; nút thêm dùng `btn pri`, chữ trắng trên nền xanh theo theme và bỏ dấu +. Giữ nhãn accessible, focus sau xóa/thêm, validation và disabled.
- `npm run test:subject-crud`, `test:login`, `test:enrollment-security`, `test:icon-security`, `check:syntax`, `build`: pass. Test Vue dùng jsdom/mocks; build cảnh báo chunk >500 kB. Reproducer hai tab mô phỏng ở trên chạy thành công theo nghĩa **đã tái hiện lỗi**.
- Chromium headless kiểm tra UI demo trên desktop 1568×817, mobile 390×844 và dark 1200×850: input/nút cùng chiều cao 46px và cùng tọa độ Y, màu nền/chữ của nút thêm, thêm/xóa, focus và khi có lỗi validation; không tràn ngang viewport. Đây là UI demo, không test backend thật hoặc accessibility audit toàn diện.
- Không có Docker/Flutter/Dart/JDK + Gradle dependencies đầy đủ trong môi trường, nên không khẳng định JUnit, build Spring hoặc Flutter pass. Chưa deploy, không chạy migration lên DB thật.
