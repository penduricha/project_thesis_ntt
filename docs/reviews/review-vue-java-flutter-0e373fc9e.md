# Rà soát Vue, Java và Flutter — nhánh Arena `0e373fc9e`

## Phạm vi, trạng thái và mức độ tin cậy

- Nhánh `arena/3e8ec2cd-project-thesis-ntt`, commit `0e373fc9e` đã push; gồm tính năng tạo môn với nhiều chương. Fetch trực tiếp `feature/apply-ui-project-thesis` cho `8fc6fbc735f139c9349eef905844fa70b5a9ee50`: so với `9191fb738` không thay Vue/Java/Flutter/deploy. Nhánh Arena chưa merge commit feature này, nhưng các project trong phạm vi không khác theo diff đó.
- Đã đọc các luồng chính Vue QBank, Spring web/admin/chat/AI worker và Flutter auth/chat/config; không kiểm tra source PHP. Đây là review theo rủi ro, **không phải audit toàn diện từng dòng**.
- Worktree còn thay đổi hardening mạng chưa commit. Các phát hiện cấu hình Compose ghi rõ nếu có ở cả commit và worktree; không coi các thay đổi chưa commit là đã có trên GitHub. Không sửa application, không commit/push, không áp schema lên CSDL thật.
- Có test Vue bằng jsdom với API giả, test SQL độc lập bằng MariaDB embedded 11.8.9; chưa chạy Spring/JUnit thật, Flutter test hay Docker integration. Vì vậy các điểm chưa tái hiện được đánh dấu là phân tích mã/cấu hình.

## P1 — ưu tiên trước demo thật hoặc dữ liệu nhạy cảm

### 1. Vue 2FA: response cũ có thể hiện khóa hoặc trạng thái của A trong phiên B — **đã tái hiện với API giả**

- [`store.js:103–115`](../../qbank-console-vue3/src/store.js) reset session cho câu hỏi nhưng không vô hiệu hóa response 2FA đang chạy, xóa `tfaSec`/`tfaGeneration`, hay dừng toàn bộ watcher 2FA. [`App.vue:136–144`](../../qbank-console-vue3/src/App.vue) gọi reset khi trạng thái/tài khoản đổi.
- [`store.js:842–859`](../../qbank-console-vue3/src/store.js) chờ `startEnrollment`, rồi ghi secret/generation và mở dialog mà không xác nhận phiên đã bắt đầu request còn hiện tại. [`TfaDialog.vue:7–12`](../../qbank-console-vue3/src/components/TfaDialog.vue) hiển thị/copy secret. [`store.js:816–824`](../../qbank-console-vue3/src/store.js) tương tự với `loadTfaStatus`.
- **Test đã chạy:** giả lập A bắt đầu request, reset session/chuyển B, sau đó trả response A chứa secret giả; dialog B mở và store chứa secret A. Test khác trả trạng thái A sau khi chuyển B và quan sát state B bị ghi đè. Không gọi server thật; chưa chứng minh khóa đã kích hoạt hay B chiếm được 2FA của A.
- **Khuyến nghị:** session generation/snapshot cho mọi async 2FA, kiểm trước mỗi ghi state/mở modal/toast, hủy watcher và xóa secret khi đổi phiên; không dùng token mới để hoàn thành thao tác cũ. Test logout/login cả cùng và khác admin, response đến muộn, SSE/poll và điều kiện lỗi.

### 2. Vue quản trị tài khoản hoạt động như dữ liệu mẫu ngay cả khi đăng nhập thật — **đã tái hiện ở mức store**

- [`store.js:33–34`](../../qbank-console-vue3/src/store.js) luôn khởi tạo `S.users` từ `USERS` mẫu. [`AdminView.vue:8–29`](../../qbank-console-vue3/src/views/AdminView.vue) hiển thị danh sách và nút tạo tài khoản; [`UserCreateDialog.vue:12–26`](../../qbank-console-vue3/src/components/UserCreateDialog.vue) gọi `createUser`.
- [`store.js:771–796`](../../qbank-console-vue3/src/store.js) tạo/sửa vai trò, reset mật khẩu và xóa/vô hiệu hóa bằng cách sửa mảng trong bộ nhớ; mật khẩu tạm sinh bằng `Math.random()`. Các hàm này không gọi API quản trị thực, không bị chặn bởi `openDialog` theo real mode. Test với `auth.isAuthenticated=true`, `isDemo=false` đã quan sát user được thêm vào mảng và mở dialog mật khẩu. Điều này **không tạo hay thay đổi tài khoản thật**, dù UI có thể làm người vận hành hiểu là đã thành công.
- **Khuyến nghị:** ở real mode vô hiệu hóa/ghi rõ chưa hỗ trợ cho đến khi có API thật và phản hồi lỗi/thành công được xác minh; không dùng `Math.random` để cấp credential thật. Tách rõ demo khỏi trang quản trị vận hành.

### 3. Phân quyền giảng viên theo môn chưa được server thực thi — **đối chiếu tĩnh, phụ thuộc chính sách nghiệp vụ**

- UI tuyên bố giảng viên chỉ thấy và thao tác môn được giao ([`vi.js:275`](../../qbank-console-vue3/src/i18n/locales/vi.js)); thực tế scope ở [`store.js:762–765`](../../qbank-console-vue3/src/store.js) dựa vào `S.users` mẫu/role preview.
- [`WebRoles.java:11–19`](../../be-web-admin/src/main/java/com/example/be_web_admin/controller/web/WebRoles.java) nêu rõ chưa có phân công môn, `STAFF` gồm ADMIN và LECTURER; [`QuestionBankController.java:41–79`](../../be-web-admin/src/main/java/com/example/be_web_admin/controller/web/QuestionBankController.java) cho STAFF gọi API danh sách/chi tiết mà không đưa adminId vào bộ lọc. Tương tự cần xem create/update/import/AI/revision/export khi thiết kế quyền.
- Đây là **chức năng hiện được cho phép theo code**, không phải bằng chứng vượt qua kiểm tra quyền đã tồn tại. Nếu chính sách thật yêu cầu tách môn, lecturer có thể truy cập dữ liệu môn khác qua API; UI không phải security boundary.
- **Khuyến nghị:** chốt chính sách; nếu cần giới hạn, lưu assignment server-side, kiểm tra trên mọi read/write theo subject và theo id, cùng test 2 lecturer và admin. Nếu mọi lecturer được phép xem tất cả, sửa thông điệp UI để không hứa giới hạn không có thật.

### 4. Mặc định Compose tách DB AI worker khỏi DB backend, trong khi backend đọc task từ DB của chính nó — **phân tích tĩnh, chưa chạy tích hợp**

- Cả [`HEAD deploy/docker-compose.yml:220,310`](../../deploy/docker-compose.yml) và worktree hardening đặt BE mặc định `ntt_university`, worker `ai_worker`; có thể bị cấu hình ngoài repo ghi đè.
- [`AiTaskService.java:82–100`](../../server-ai-worker/src/main/java/com/example/server_ai_worker/service/ai/AiTaskService.java) ghi task vào DB worker. [`AiCheckService.java:105–129,157–176`](../../be-web-admin/src/main/java/com/example/be_web_admin/service/qbank/AiCheckService.java) kiểm tra và đọc task từ repository của BE; cache ban đầu được làm mới từ DB sau khi cũ. Nếu hai schema độc lập như mặc định, BE không nhìn thấy task do worker ghi; tùy schema/constraint worker còn có thể từ chối insert trước đó. Chưa có log runtime xác nhận kịch bản nào xảy ra.
- **Khuyến nghị:** chốt kiến trúc một nguồn sự thật cho task/suggestion, quyền DB và reference tới question/revision; hoặc thiết kế API đồng bộ rõ ràng. Test submit → poll quá 5 giây → result/decision, Redis mất và mất response trên cùng staging cách ly. Không tự trỏ chung production DB hay đổi schema khi chưa duyệt.

### 5. Tìm kiếm thông minh dùng index môn giả và gửi cả câu tự nhiên làm keyword — **đã tái hiện với API giả**

- [`SearchView.vue:22,44–53,81–90`](../../qbank-console-vue3/src/views/SearchView.vue) ánh xạ regex sang index cố định 0–4, sau đó dùng `COURSES[index].subjectId`; danh sách thật được tải từ API và thứ tự có thể khác. Nếu không có từ `chứa`, request còn gửi cả câu tự nhiên vào `q`; [`QuestionSpecs.java:37–42`](../../be-web-admin/src/main/java/com/example/be_web_admin/service/qbank/QuestionSpecs.java) tìm `LIKE` trên stem/title chứ không phân tích ý định.
- **Test:** catalog giả đặt "Môn khác" tại index 1 và "Cơ sở dữ liệu" tại index 2. Tìm `câu hỏi dễ môn cơ sở dữ liệu` đã gửi subjectId của "Môn khác" cùng toàn bộ câu làm `q`. Kết quả thật tùy dữ liệu, nhưng tham số sai đã xác nhận. Nếu ít môn hơn index cố định, dòng dựng mô tả `COURSES[F.course].id` còn có thể lỗi.
- **Khuyến nghị:** resolve theo subjectId/code/tên từ catalog thật, tách keyword khỏi cấu trúc truy vấn và hiển thị khi không hiểu; xử lý phân trang/lọc độ khó trên server hoặc báo rõ giới hạn 100 dòng.

### 6. Câu hỏi không có topic được hiển thị/xuất vào chương đầu — **đã tái hiện với API giả**

- Schema cho phép `ntt_questions.topic_id NULL` ([`2026-11-19-02-business-tables.sql:115–120`](../../be-web-admin/sql/2026-11-19-02-business-tables.sql)). [`store.js:227–230`](../../qbank-console-vue3/src/store.js) biến index không tìm thấy thành 0; [`moodleXml.js:7–12`](../../qbank-console-vue3/src/services/moodleXml.js) dùng index đó để dựng category.
- **Test:** API giả trả câu `topicId=null`; state vẫn giữ `topicId=null` nhưng `tp=0`, XML xuất gắn tên chương đầu. Có thể hiển thị, lọc hoặc xuất sai danh mục; không chứng minh DB tự bị cập nhật sai.
- **Khuyến nghị:** biểu diễn rõ "chưa có chương"/unknown bằng sentinel, giữ topicId thật và có chính sách export riêng; test null, topic bị thiếu và thay đổi thứ tự.

### 7. Flutter chat: retry/callback từ phiên cũ có thể ảnh hưởng phiên mới — **phân tích tĩnh, chưa chạy Flutter**

- [`chat_api_service.dart:166–199`](../../app_mobile/lib/features/chat/data/api/chat_api_service.dart) thử lại request sau 401 bằng access token hiện tại nếu token đã đổi, không đối chiếu identity/session ban đầu. A request → logout → B login → A nhận 401 có thể khiến cùng method/body chạy bằng token B nếu B được server cho phép.
- [`chat_controller.dart:168–185,204–225,347–359`](../../app_mobile/lib/features/chat/application/chat_controller.dart) dùng `_running` thay vì generation cho response in-flight; sau B start, response A có thể ghi state B. Cần test runtime; không khẳng định đã vượt phân quyền server.
- **Khuyến nghị:** ràng buộc retry và mọi callback theo session generation/identity, hủy hoặc bỏ kết quả cũ, dùng test `Completer` với hai tài khoản.

### 8. Migration catalog nguyên gốc không chạy trên MariaDB 11.8 embedded — **đã tái hiện SQL, chưa xác nhận 11.4**

- Script [`2026-11-19-02-business-tables.sql:53–72`](../../be-web-admin/sql/2026-11-19-02-business-tables.sql) tạo `ntt_topics` với `CHECK (parent_id IS NULL OR parent_id <> topic_id)` trong khi `topic_id` AUTO_INCREMENT. MariaDB **11.8.9 embedded** trả lỗi 1901 `AUTO_INCREMENT cannot be used in the CHECK clause` khi chạy DDL nguyên gốc trong DB bộ nhớ.
- Bỏ CHECK đó **chỉ trong thử nghiệm tạm**, sau đó test SQL insert thứ tự và rollback khi trùng pass. Không sửa migration repo và không dùng kết quả DDL đã sửa làm bằng chứng migration nguyên gốc pass. Compose chỉ định **11.4**, chưa test được; schema thực tế có thể đã được tạo theo cách khác.
- **Khuyến nghị:** kiểm tra script nguyên bản trên MariaDB 11.4 disposable, rà soát migration và phương án bảo vệ cây chủ đề; xác minh schema thật trước mọi migration. Tính năng thêm nhiều chương chưa được test JPA/MariaDB end-to-end.

## P2 — độ tin cậy và vận hành

### 9. Chat realtime có thể thiếu sự kiện khi queue đầy

[`ChatEventDispatcher.java:49–60`](../../be-web-admin/src/main/java/com/example/be_web_admin/chat/event/ChatEventDispatcher.java) bỏ event khi executor queue đầy; [`chat_controller.dart:262–307`](../../app_mobile/lib/features/chat/application/chat_controller.dart) dừng polling khi socket connected. Suy ra client có thể stale đến lần đồng bộ/reconnect khác dù socket còn sống. Chưa tái hiện tải thật. Cân nhắc sequence/cursor và reconcile định kỳ; test queue saturation, đảo thứ tự và nhiều instance.

### 10. Các chức năng catalog/XML mock đã được chặn ở real mode, nhưng còn hiển thị nút

[`store.js:458–460`](../../qbank-console-vue3/src/store.js) chặn `openDialog('topics')` và `openDialog('import')` trong phiên thật, thay bằng cảnh báo. Do đó **không kết luận người dùng thông thường đang lưu giả** qua hai nút này. Tuy nhiên, [`QuestionBankView.vue:59–72`](../../qbank-console-vue3/src/views/QuestionBankView.vue) và [`App.vue:241`](../../qbank-console-vue3/src/App.vue) vẫn hiển thị nút. Các implementation [`TopicManagerDialog.vue:17–38`](../../qbank-console-vue3/src/components/TopicManagerDialog.vue) / [`store.js:752–759`](../../qbank-console-vue3/src/store.js) là local mock; còn luồng nhập trong [`CourseQuestionImport.vue`](../../qbank-console-vue3/src/components/CourseQuestionImport.vue) có gọi API thật và đã có test mock riêng. Nên ẩn/đánh dấu chưa hỗ trợ hoặc kết nối API; không bỏ guard trước khi có backend.

### 11. Rủi ro triển khai và auth đã báo trước vẫn cần xử lý

- Nhánh commit vẫn dùng chung `IP_ADDRESS=mariadb` cho DB/Redis và publish cổng demo; worktree hardening tách host và hạn chế cổng nhưng **chưa commit/push/test Compose**. Dockerfile NGINX trên commit cần `fe_web_admin` nhưng source không có trong Git. Xem [review mạng](review-network-security-9191fb738.md) và [review chat](review-moodle-chat-cross-stack-8fc6fbc.md).
- Token Vue lưu `localStorage` nên XSS nếu xảy ra có thể đọc token; không phải bằng chứng đã có XSS. WS ticket đi qua query có thể bị log ở cấu hình commit, bản hardening log chưa được tích hợp. Auth TOTP/Redis/DB/recovery vẫn cần test sự cố và race, không coi test primitive là end-to-end.

## Kiểm tra đã chạy và giới hạn

- Vue trên worktree: `test:subject-crud`, `test:crud-lifecycle`, `test:topic-picker`, `test:course-import`, `test:login`, `test:enrollment-security`, `check:syntax`, build và `check-i18n-settings.mjs` pass. Vite cảnh báo chunk >500 kB; khi chạy song song có cảnh báo cổng HMR 24678 đã dùng. Một số log `offline`/`Silent refresh failed` là các nhánh lỗi được test; các lệnh trả exit 0.
- Test jsdom tùy biến bằng API giả tái hiện #1, #2, #5, #6; đồng thời xác nhận guard #10. Không truy cập tài khoản hay dịch vụ thật.
- SQL MariaDB 11.8 embedded: DDL nguyên bản #8 fail; bản sửa tạm bỏ một CHECK pass test insert và rollback. Không phải MariaDB 11.4/JPA/JDBC.
- Môi trường không có Docker daemon, Flutter/Dart và JDK/Gradle đầy đủ; Gradle wrapper từng bị chặn SSL khi tải. Chưa chạy Spring/JUnit, Flutter analyze/test/build, MariaDB 11.4, WebSocket hay các luồng tích hợp thật. Vue test/build pass không phủ nhận những phát hiện ở trên.

## Thứ tự đề xuất

1. Chặn nhầm lẫn quản trị tài khoản thật và sửa race 2FA/Flutter chat theo session.
2. Chốt và thực thi chính sách phân quyền môn; giải quyết một nguồn sự thật của AI task.
3. Sửa tìm kiếm theo danh tính môn thật và xử lý câu chưa có chương khi hiển thị/xuất.
4. Trên staging cách ly: kiểm thử migration MariaDB 11.4, tạo môn nhiều chương qua Vue → Spring → DB → reload, rồi kiểm thử auth/AI/chat với lỗi mạng và hai tài khoản.
