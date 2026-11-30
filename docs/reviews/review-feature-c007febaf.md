# Review full-stack và ATTT theo đề cương

## Phạm vi và kết luận

- Snapshot review: nhánh `feature/apply-ui-project-thesis` trên GitHub tại commit **`c007febaf1bdee0bd445c76160ab390191e76fce`**, được fetch để đọc; không chuyển nhánh làm việc. Link code bên dưới cố định vào commit này.
- Bỏ qua source project PHP theo yêu cầu; chỉ xem cấu hình triển khai liên quan và đường xuất Moodle XML của Vue.
- Đối chiếu PDF 66 trang, đặc biệt §1.3–1.6 (trang PDF 13–19), §4.2–4.3 (trang PDF 58–60). Đề cương yêu cầu Qwen2.5-14B-Instruct Q4_K_M, đánh giá theo nhóm lỗi so với nhãn người/baseline, thử nghiệm prompt, tìm kiếm ngôn ngữ tự nhiên, Moodle XML và TOTP Flutter.
- Đây là **review tĩnh có chạy một số test Vue**, không phải pentest, kiểm thử tải, kiểm toán toàn bộ quyền hay xác nhận hệ thống đã triển khai. Mức P1/P2 là mức ưu tiên xử lý trong review, không phải CVSS.

**Kết luận:** hệ thống có nền tảng chức năng phù hợp hướng đề tài, nhưng cấu hình Compose mặc định chưa chứng minh chạy xuyên suốt luồng AI và TOTP; bộ đánh giá demo không đủ làm bằng chứng nghiên cứu, đặc biệt có rò rỉ nhãn logic vào prompt. Không nên dùng cấu hình này cho người dùng thật hoặc báo cáo metric demo là kết quả khoa học chính thức.

## Phát hiện ưu tiên

### P1-01 — Nhãn đáp án bị lộ vào đầu vào đánh giá AI

**Bằng chứng:** [`gen_eval_questions.py:3602–3608`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/python_demo_llm/gen_eval_questions.py#L3602-L3608) thêm câu “Đáp án thực sự đúng là phương án…” vào `explanation` khi chèn lỗi logic. [`DemoEvalService.java:426–436`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/server-ai-worker/src/main/java/com/example/server_ai_worker/demo/DemoEvalService.java#L426-L436) chuyển explanation vào input; [`AiPromptFactory.java:159–170`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/server-ai-worker/src/main/java/com/example/server_ai_worker/service/ai/AiPromptFactory.java#L159-L170) đưa nó vào prompt. Kiểm tra tệp dataset trong snapshot cho thấy **200/200 mẫu gold `logic` có marker này; 0/800 mẫu còn lại có marker đó**.

**Tác động:** mô hình nhận gợi ý đáp án đúng và một dấu hiệu gần như định danh nhãn logic; kết quả không đo độc lập năng lực phát hiện lỗi và không đáp ứng RQ1 theo đề cương. Chưa chạy model nên không khẳng định model đã khai thác marker hay đưa ra điểm số cụ thể.

**Khuyến nghị:** tách hoàn toàn input thí nghiệm và ground truth, bỏ marker/đáp án thật khỏi mọi trường được gửi LLM; lưu nhãn ở kho đánh giá riêng. Audit thủ công và tự động toàn bộ các trường, ví dụ few-shot và các trường hợp tương tự trước khi khóa TEST. Chạy lại toàn bộ kết quả sau khi sửa.

### P1-02 — DB mặc định của worker khác DB mà backend đọc kết quả AI

**Bằng chứng:** Compose đặt backend mặc định `ntt_university` tại [`docker-compose.yml:220–223`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/deploy/docker-compose.yml#L220-L223), worker mặc định `ai_worker` tại [dòng 303–312](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/deploy/docker-compose.yml#L303-L312). Worker ghi task vào DB của chính nó ([`AiTaskService.java:93–99`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/server-ai-worker/src/main/java/com/example/server_ai_worker/service/ai/AiTaskService.java#L93-L99)); backend lại tìm task/suggestion bằng repository DB backend ([`AiCheckService.java:100–106`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/be-web-admin/src/main/java/com/example/be_web_admin/service/qbank/AiCheckService.java#L100-L106), [`QuestionService.java:165–172`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/be-web-admin/src/main/java/com/example/be_web_admin/service/qbank/QuestionService.java#L165-L172)).

**Tác động:** với hai database mặc định khác nhau, không có bằng chứng code đang đồng bộ task/suggestion giữa hai DB; backend có thể không thấy kết quả worker, hoặc tạo task thất bại tùy schema/FK thực tế. Chưa chạy Compose/MariaDB để xác nhận triệu chứng cụ thể.

**Khuyến nghị:** quyết định rõ kiến trúc: hoặc cho hai service dùng cùng schema nghiệp vụ với quyền DB tối thiểu và migration được quản lý; hoặc worker sở hữu DB riêng và backend lấy kết quả qua API/event có idempotency. Tách bảng demo khỏi dữ liệu thật một cách có chủ đích, không chỉ đổi tên DB. Thêm smoke test từ tạo câu → submit → hoàn tất → hiển thị/duyệt suggestion trên Compose sạch.

### P1-03 — Redis, MariaDB và AI worker được publish ra host; Redis có thể không có mật khẩu

**Bằng chứng:** [`docker-compose.yml:118–143`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/deploy/docker-compose.yml#L118-L143) publish MariaDB không chỉ định host IP và cấu hình `root@%`; [dòng 169–190](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/deploy/docker-compose.yml#L169-L190) publish Redis, cho phép password rỗng và chạy không `requirepass`; [dòng 333–339](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/deploy/docker-compose.yml#L333-L339) publish worker. `internal: true` của mạng Docker không ngăn truy cập cổng đã publish trên host. Khả năng truy cập thực tế còn phụ thuộc firewall và cấu hình Docker.

**Tác động:** trên host có thể truy cập từ mạng, Redis không mật khẩu có thể làm lộ/sửa trạng thái phiên, hàng đợi và dữ liệu khác; tài khoản root làm tăng ảnh hưởng nếu credential bị lộ. Worker yêu cầu internal token, nên **không** kết luận người ngoài mặc nhiên gọi API thành công.

**Khuyến nghị:** bỏ publish DB/Redis/worker trong triển khai thật; nếu chỉ debug, bind `127.0.0.1` và có firewall. Bắt buộc Redis ACL/mật khẩu; cấp user DB riêng theo quyền tối thiểu, không dùng root. Đưa HTTPS lên reverse proxy, kiểm thử từ máy bên ngoài. Mặc định Compose hiện chỉ phù hợp môi trường demo cô lập.

### P1-04 — Migration fence bắt buộc nhưng không tự chạy

**Bằng chứng:** [`EnrollSessionServiceImpl.java:66–73`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/be-web-admin/src/main/java/com/example/be_web_admin/service/redis/impl/EnrollSessionServiceImpl.java#L66-L73) bắt buộc probe bảng fence trước khi tạo khóa. [`EnrollmentFenceStore.java:23–27`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/be-web-admin/src/main/java/com/example/be_web_admin/security/EnrollmentFenceStore.java#L23-L27) truy vấn bảng; [SQL fence:1–12](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/be-web-admin/sql/2026-11-23-totp-enrollment-fences.sql#L1-L12) ghi rõ không tự áp. Compose khởi tạo DB và JPA `update`, không thấy bước áp file SQL này trong cấu hình đã rà.

**Tác động:** trên DB sạch chưa tạo bảng fence, bắt đầu enrollment 2FA bị từ chối thay vì hoạt động. Không thể lấy việc người dùng đã test thành công trên một môi trường làm bằng chứng Compose sạch hoạt động.

**Khuyến nghị:** quản lý migration versioned, kiểm tra checksum/schema, thứ tự và quyền chạy; test cả DB mới lẫn DB đang dùng, rollback/restore trên môi trường riêng. Không tự áp SQL đề xuất vào production trước khi review và test Redis–DB; ghi rõ yêu cầu vận hành.

### P1-05 — Race login với bật/tắt 2FA và refresh mất response

**Bằng chứng:** login đọc admin và credential rồi cấp token theo các bước riêng, không khóa cùng transaction với thay đổi 2FA: [`AdminLoginServiceImpl.java:84–104,128–147`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/be-web-admin/src/main/java/com/example/be_web_admin/service/jpa/impl/AdminLoginServiceImpl.java#L84-L147). Refresh đánh dấu token cũ đã dùng và xóa trước khi tạo cặp mới: [`AdminTokenServiceImpl.java:86–96`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/be-web-admin/src/main/java/com/example/be_web_admin/service/redis/impl/AdminTokenServiceImpl.java#L86-L96), [`AdminControllerMgmtWeb.java:174–190`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/be-web-admin/src/main/java/com/example/be_web_admin/controller/web/AdminControllerMgmtWeb.java#L174-L190).

**Tác động:** login có thể quyết định dựa trên trạng thái 2FA cũ nếu confirm/disable xen vào; mất response hoặc lỗi sau khi tiêu thụ refresh cũ có thể khiến client không phục hồi được phiên. Đây là kịch bản rủi ro từ thứ tự code, chưa đo bằng concurrent integration test. Token hiện là bearer, không có bằng chứng mật mã gắn thiết bị.

**Khuyến nghị:** xác định điểm tuyến tính và chính sách cho trạng thái 2FA theo version/admin lock; kiểm thử giao nhau login/confirm/disable/khóa tài khoản. Thiết kế refresh rotation có sender binding, replay detection, idempotency và xử lý mất response/failover, không coi request ID hoặc hash token đơn thuần là bằng chứng sở hữu.

### P1-06 — Phục hồi khi mất thiết bị và confirm idempotent chưa hoàn chỉnh trên feature

**Bằng chứng:** Flutter trên snapshot này gọi confirm cũ và dùng receipt bằng TOTP để đối chiếu credential khi còn phiên tại [`enrollment_service.dart:361–383,455–467`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/app_mobile/lib/features/authenticator/data/service/enrollment_service.dart#L361-L383). Controller confirm-v2 chỉ là prototype tắt mặc định ([`IdempotentEnrollmentConfirmController.java:18–21`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/be-web-admin/src/main/java/com/example/be_web_admin/controller/mobile/IdempotentEnrollmentConfirmController.java#L18-L21)). Kế hoạch repo mô tả recovery-code store/takeover mới là primitive, chưa có flow người dùng đầy đủ.

**Tác động:** mất thiết bị, hết phiên, hoặc confirm có kết quả mơ hồ vẫn có thể cần can thiệp; không được mô tả recovery codes/takeover/confirm-v2 là đã hoàn thiện. Commit thử nghiệm `b05ad9880` ở branch phiên trước **không nằm trong feature đã review**.

**Khuyến nghị:** định nghĩa quy trình khôi phục danh tính, một lần sử dụng và audit; hoàn thiện cấp/lưu/ACK/consume/revoke recovery codes cùng thử nghiệm DB. Thiết kế takeover sau xác thực đầy đủ và xác nhận rõ, thu hồi đúng phiên cũ, bảo vệ race/mất response. Kiểm chứng receipt, client cũ và migration trước khi bật.

### P2-07 — Đánh giá demo khác phương pháp của đề cương

**Bằng chứng:** [`DemoEvalService.java:48–57,380–396`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/server-ai-worker/src/main/java/com/example/server_ai_worker/demo/DemoEvalService.java#L48-L57) chọn **một** suggestion severity cao nhất, còn đề cương PDF trang 60 tính TP/FP/FN theo các nhóm lỗi được đề xuất. [`DemoEvalService.java:505–521`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/server-ai-worker/src/main/java/com/example/server_ai_worker/demo/DemoEvalService.java#L505-L521) loại lỗi kỹ thuật khỏi confusion; `error_count` được đếm riêng. Dataset demo là 1.000 câu tổng hợp nhiều môn và tiếng Việt/Anh ([README:54–60](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/server-ai-worker/src/main/resources/demo/README.md#L54-L60)), không phải thiết kế dự kiến 300 câu tiếng Việt, DEV/TEST và nhãn người độc lập ở PDF trang 59. Rule hiện tại chủ yếu kiểm tra trống/lộ đáp án/trùng phương án ([`RulePreflightChecker.java:39–98`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/server-ai-worker/src/main/java/com/example/server_ai_worker/service/ai/RulePreflightChecker.java#L39-L98)), không phải baseline từ điển chính tả/độ dài đầy đủ như mô tả E1.

**Tác động:** confusion đơn nhãn và Micro-F1 = accuracy trong demo không tương đương phép đo theo tập lỗi đề cương; loại ca lỗi khỏi mẫu đánh giá có thể làm metric có điều kiện trông tốt hơn. Không khẳng định các thử nghiệm khác không tồn tại ngoài repo.

**Khuyến nghị:** tạo dataset riêng có chấp thuận nguồn, nhãn độc lập, adjudication, kappa, split DEV/TEST tránh trùng mẫu; đo đa nhãn theo issue type, báo cả tỷ lệ lỗi/coverage và định nghĩa ca không trả lời; bootstrap CI, p50/p95, JSON validity và tìm kiếm exact match. Lưu cấu hình run, dataset/prompt/model digest, seed và raw output có kiểm soát truy cập. Chạy baseline/zero/few/CoT trên cùng test và công bố phương pháp; không dùng dataset demo thay thế nhãn người.

### P2-08 — Moodle XML mới kiểm tra well-formed, chưa chứng minh import giữ nguyên nội dung

**Bằng chứng:** [`moodleXml.js:3–15`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/qbank-console-vue3/src/services/moodleXml.js#L3-L15) tạo XML trong trình duyệt, đặt `format="html"`, và `isValidXml` chỉ dùng `DOMParser` tìm parsererror. [`MoodleView.vue:16–20`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/qbank-console-vue3/src/views/MoodleView.vue#L16-L20) hiển thị trạng thái dựa trên phép kiểm tra đó.

**Tác động:** XML đúng cú pháp không bảo đảm đúng ngữ nghĩa/định dạng được Moodle phiên bản mục tiêu nhập, không chứng minh bảo toàn dữ liệu, dấu đặc biệt hay HTML. Đây là thiếu bằng chứng/khả năng lỗi dữ liệu, không khẳng định đã import thất bại.

**Khuyến nghị:** kiểm tra cách biểu diễn plain text so với HTML và quy tắc escaping; tạo fixture tiếng Việt, `<`, `&`, `]]>`, HTML, bốn đáp án và đáp án đúng. Thực hiện import vào Moodle được chỉ định, export lại và so sánh nội dung/số câu/đáp án/category; báo tỷ lệ nhập thành công thực tế theo PDF trang 58.

### P2-09 — SSE vẫn có khoảng race thu hồi và lưu token browser

**Bằng chứng:** [`TwoFaEventServiceImpl.java:79–86`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/be-web-admin/src/main/java/com/example/be_web_admin/service/redis/impl/TwoFaEventServiceImpl.java#L79-L86) kiểm tra rồi gửi trạng thái; revoke có thể xảy ra sau kiểm tra, registry local theo instance. [`TokenLogin.js:63–65,86–88`](https://github.com/penduricha/project_thesis_ntt/blob/c007febaf1bdee0bd445c76160ab390191e76fce/qbank-console-vue3/src/auth/TokenLogin.js#L63-L88) lưu access/refresh bearer trong localStorage.

**Tác động:** một sự kiện in-flight có thể đến sau logout; XSS nếu xảy ra có thể đọc token từ localStorage. Không khẳng định đã có lỗ hổng XSS khai thác được hoặc mọi event đều bị lộ.

**Khuyến nghị:** coi SSE là invalidation hint, tải trạng thái qua request có quyền; trước khi đổi payload cần kiểm kê client cũ, versioning và test multi-instance. Thiết kế giới hạn thông tin và semantics cho in-flight thay vì hứa không có byte nào sau revoke. Xem xét BFF/HttpOnly cookie với CSRF protection, CSP và kiểm thử XSS; bảo vệ token/heap dump/log.

## Đối chiếu nhanh với đề cương

| Nội dung | Bằng chứng trong code | Trạng thái review |
|---|---|---|
| Quản lý câu hỏi, phiên bản, duyệt AI | `QuestionBankController`, `QuestionService`, `SuggestionReviewService` | Có triển khai; cần test phân quyền, race, end-to-end và các ca lỗi thực tế. |
| Qwen/Q4, prompt, queue, structured output | `AiPromptFactory`, `OllamaClient`, `AiDispatcher`, cấu hình model | Có code và các mode prompt; chưa chạy Ollama/đối chiếu digest model và chưa có kết quả đo thực nghiệm ở đây. |
| Đánh giá RQ1–RQ3 | `demo/DemoEvalService`, dataset demo | Có bộ demo, nhưng sai khác phương pháp nghiên cứu và có nhãn bị lộ như P1-01/P2-07. |
| Tìm kiếm ngôn ngữ tự nhiên | `AiPromptFactory.buildNlSearch`, query có cấu trúc | Có luồng xử lý; chưa kiểm chứng 50 truy vấn và exact match theo E8. |
| Moodle XML | `moodleXml.js`, `MoodleView.vue` | Có xuất và parse; chưa kiểm thử import/export Moodle thật. |
| TOTP/Flutter | login, enrollment, secure storage | Có code và người dùng báo test luồng cơ bản thành công ở môi trường của mình; migration mới, recovery và race chưa được xác minh. |
| Docker Linux và RQ4 | `deploy/docker-compose.yml` | Có cấu hình; P1-02–04 chặn kết luận trên Compose sạch. Chưa đo tải, cô lập lỗi hay RAM <26 GB. |

## Kiểm tra đã thực hiện và giới hạn

- Trích xuất, đọc PDF và đối chiếu các mục nêu trên. Đếm tĩnh dataset: 200/200 logic có marker, 0/800 non-logic có marker.
- Chạy trên bản trích xuất commit feature với dependency Node hiện có: `npm run test:login`, `node tools/check-enrollment-recovery.mjs`, `npm run check:syntax`, `npm run build`: **đều pass**. Các test này không xác minh Spring/Flutter/MariaDB/Moodle/Colab.
- Môi trường hiện không có Java/JDK build, Flutter/Dart, Docker hoặc MariaDB để compile/chạy integration; chưa chạy quét dependency, secrets lịch sử, kiểm thử xâm nhập hay môi trường người dùng. Không suy diễn đã kiểm thử các phần đó.
- Không sửa source, không deploy, không áp migration. Bản review là file độc lập ở branch làm việc hiện tại; snapshot code đối chiếu là commit feature đã ghi đầu báo cáo.

## Thứ tự khuyến nghị

1. **Trước khi chạy thực nghiệm:** loại leakage, tạo nhãn người và quy trình DEV/TEST, cố định protocol; chạy lại toàn bộ số liệu.
2. **Trước demo end-to-end:** thống nhất DB của worker/backend, quản lý migration fence, chạy Compose sạch và smoke test AI/2FA/Moodle XML trên dữ liệu riêng.
3. **Trước dùng người thật:** đóng cổng nội bộ, TLS, least privilege, xử lý auth/recovery/race; test failure/replay/rollback và kiểm thử ATTT độc lập.
4. **Trước bảo vệ:** lưu minh chứng dữ liệu/nhãn/model/digest, metrics RQ1–RQ4, p50/p95, test Moodle và tài nguyên, phân biệt kết quả đo với mục tiêu dự kiến.
