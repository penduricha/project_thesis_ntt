# Xử lý P0/P1/P2 ngoài PHP — WIP, chưa sẵn sàng production

## Phạm vi và điều kiện tiên quyết

Không sửa mã PHP/Moodle. Không chạy migration, không cấp quyền DB, không thay đổi volume,
không deploy và không thu hồi/rotate secret thật. Nhánh feature `6f0a9f117` có phần
ngoài PHP giống HEAD `c435df040` tại thời điểm bắt đầu đợt này.

**Bắt buộc:** quản trị viên phải thu hồi/rotate các token từng hardcode trong
`python_demo_llm/test_llm.ipynb` và `fix_error_quiz.ipynb`, kiểm tra nơi tái sử dụng
và log. Xóa khỏi file hiện tại không xóa lịch sử Git, bản clone, artifact hoặc log.
Hai notebook giờ lấy `COLAB_URL` và `COLAB_TOKEN` từ environment; không ghi lại
vào notebook/output. `deploy/tests/check_notebook_credentials.py` chỉ là kiểm tra
hẹp token dạng literal, không thay thế secret scanning toàn bộ repo/lịch sử.

## Đã thay đổi trong source

- Theo lựa chọn của chủ dự án, khôi phục `fe_web_admin` từ parent của commit
  `7014a7f08`, trừ `.env` cũ; cập nhật lockfile và dependencies theo npm audit,
  build production dùng URL API cùng origin, bỏ log object lỗi và xóa `toString`
  lộ mật khẩu. **Đây là source lịch sử, không phải bản đã được xác minh tương thích
  backend hiện tại.** Đặc biệt session/refresh và 2FA của admin cũ chưa được port
  sang generation/fencing mới; không công bố trang này cho production cho đến khi
  hoàn thành audit, cập nhật và test tích hợp. Không bật server gate IDB trong khi
  client này chưa được nâng cấp.
- Sửa `.dockerignore` không đưa biến `.env.*`, khóa và certificates vào context;
  cho phép ảnh cần thiết của hai frontend. Image NGINX kiểm tra cú pháp với hostname
  giả trong bước build rồi khôi phục cấu hình tên service thật. Cần test Docker
  thực tế; syntax test không kiểm runtime DNS, proxy hoặc TLS.
- Compose tích hợp cho backend và worker cùng `MARIADB_DBS`; tắt worker demo
  issue-type seed vào DB chính và thêm `stop_grace_period: 160s`. **Không tự gộp hoặc di chuyển dữ liệu** từ DB cũ
  `ai_worker`; cần backup, migrations, grants và thử trên staging. Compose vẫn là
  dev và `ddl-auto=update` vẫn có thể sửa schema: không chạy thay đổi này lên DB
  hiện hữu trước khi đánh giá schema và dữ liệu.
- Hai cây AI worker: startup validates node URL/token giống policy runtime; sweeper
  có thể hết hạn task `pending` ngay cả khi không có node, bằng UPDATE có điều kiện
  trạng thái và thời hạn. Cache/PubSub vẫn là best-effort, MariaDB là nguồn sự thật;
  đây **không** sửa race giữa các lượt xử lý task `running`.
- Backend không log/trả upstream body hay exception message từ `AiWorkerClient`;
  đã bổ sung JUnit nhưng chưa chạy được. Không loại trừ mọi nguồn log nhạy cảm khác.
- Android release không dùng debug signing; lấy cấu hình từ environment hoặc
  `android/key.properties` không commit. Cần đủ `ANDROID_KEYSTORE_PATH`,
  `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` hoặc
  các property `storeFile`, `storePassword`, `keyAlias`, `keyPassword`. Đường dẫn
  tương đối tính từ `app_mobile/android`; thiếu cấu hình khi tạo release sẽ báo lỗi.
  Chưa build Android để xác nhận; phải test cả trường hợp có/không có khóa.
- Có workflow CI non-PHP cho Vue, notebook check, build image NGINX và một số JUnit.
  Workflow chưa chạy tại GitHub; không bao gồm đầy đủ integration tests, Flutter,
  security scan toàn repo, image scan hay kiểm chứng sản phẩm production.

## Blocker còn lại — không được coi là đã vá

1. **P1 AI fencing:** claim lại task `running` chưa có lease/epoch riêng; worker cũ
   có thể ghi kết quả/suggestions cho lượt mới. Cần migration lease, CAS trên mọi
   chuyển trạng thái, transaction cho suggestions + result, và xử lý cache/events
   sau commit. Test JPA/MariaDB thật với worker chậm, reclaim, shutdown, lỗi commit,
   retry, Redis outage và nhiều instance. Không deploy AI quan trọng trước khi xong.
2. **P1 auth web:** mặc định Vue dùng hai localStorage key và race còn tái hiện.
   IDB là prototype mặc định tắt, chưa E2E với Spring/Redis. Client admin cũ có
   cùng vấn đề và chưa hỗ trợ gate mới. Không bật từng phần hoặc mở cho production.
3. **P1 production infrastructure:** TLS/cert/DNS/LB, DB users/grants/migrations,
   Redis ACL riêng (DB index không phải ACL), audit secret và egress firewall chưa
   provision/test. Compose mặc định vẫn fallback root, dùng Redis default và có thể
   tự sửa schema; chưa production-ready. Không chỉ đổi bind address thành public.
   `deploy/NETWORK-SECURITY.md` là hướng dẫn, không phải bằng chứng hạ tầng an toàn.
4. **P2 Flutter:** lưu nhiều key và promote 2FA chưa nguyên tử qua crash/isolate;
   cần thiết kế record có version, migration/recovery và test fault injection với
   secure storage thật. Android signing cũng chưa được kiểm chứng bằng Gradle.
5. **P2 kiểm thử CI:** cần Docker Compose, Spring/JPA/MariaDB/Redis, Dart/Flutter,
   trình duyệt thật cùng backend, TLS/WSS, failover/outage, security/dependency
   scanners và kiểm thử quyền/khả năng phục hồi trên staging. API availability,
   Pub/Sub và log redaction cần kiểm thử trong môi trường thực tế.

## Kết quả xác minh cục bộ

- `npm ci`, `npm audit --audit-level=high`, network config check, production build
  của `fe_web_admin`: pass; audit trả 0 advisory tại thời điểm chạy.
- Vue QBank: network config check (kể cả chặn path có query/fragment), `test:login`,
  `test:session-store-experimental`, `test:enrollment-security`, `check:syntax`, `build` pass; HTTP trong các test
  auth là fake/mocked, không phải E2E. Bundle có cảnh báo >500 kB.
- Notebook literal check pass. NGINX thật với fake upstream pass proxy syntax,
  header, WS handshake, rate limiting và log checks; không kiểm TLS thật.
- Các câu SQL expiry trích trực tiếp từ repository chạy trên MariaDB WASM 11.8.9:
  hết hạn, claim xen kẽ và timestamp pass. Không phải MariaDB 11.4, JDBC hay JPA.
- Tree-sitter parse các Java đã sửa pass; đây không phải compile. JUnit mới chưa
  chạy do thiếu JDK/Gradle dependencies; Docker, Flutter/Dart và Android Gradle
  cũng chưa chạy trong môi trường này. Không được thay những test đó bằng kết quả
  syntax/mocks ở trên.
