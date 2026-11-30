# Rà soát Vue, Java, Flutter khi feature bổ sung chat Moodle

## Phạm vi và kết luận chính

- Snapshot feature thực tế: `8fc6fbc735f139c9349eef905844fa70b5a9ee50`, fetch trực tiếp `feature/apply-ui-project-thesis`. Đối chiếu với `9191fb738`: commit mới chỉ sửa plugin/theme trong `php_moodle_503`; **không thay đổi Java, Flutter, Vue hoặc deploy**. Đây không phải bằng chứng tích hợp liên thông.
- Tôn trọng phạm vi không review source PHP: có đọc README plugin để nắm hợp đồng/vận hành, không kiểm định tính đúng, phân quyền hay bảo mật của implementation Moodle và không nhận lại các test được README kể là do lượt này thực hiện.
- Không chỉnh ứng dụng, không merge/commit, không deploy/migration trong lượt review này. Nhánh Arena có các thay đổi mạng **chưa commit** từ lượt trước; report này phân biệt snapshot feature với các thay đổi đó.
- Chat Moodle và chat admin Spring/Flutter là **hai hệ thống khác nhau** theo mã/README đã xem. Điều này không phải lỗi nếu phạm vi yêu cầu là tách biệt. Chưa thấy Vue QBank hoặc Flutter/Spring gọi API chat Moodle; `MoodleView.vue` là nhập/xuất XML câu hỏi.

## P1 — vá hoặc xác minh trước demo / dùng nhiều tài khoản

### 1. Flutter: request cũ có thể dùng token của tài khoản mới khi retry

[ChatApiService.dart:166–199](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/app_mobile/lib/features/chat/data/api/chat_api_service.dart#L166-L199) gửi token, gặp 401 thì lấy token hiện tại và nếu khác token cũ, dùng nó để thử lại cùng method/path/body. Chưa thấy đối chiếu tài khoản/session ban đầu với token hiện tại. Kịch bản: request của A bị trì hoãn → A logout → B đăng nhập trên cùng thiết bị → response 401 cũ của A đến → code có thể gửi lại thao tác của A với token B. Server vẫn phải kiểm tra quyền B, nên không khẳng định có thể vượt phân quyền server; nhưng nếu B có quyền trên cùng conversation thì thao tác hoặc nội dung A có thể bị thực hiện dưới danh tính B.

[ChatController.dart:168–185,204–247,347–359](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/app_mobile/lib/features/chat/application/chat_controller.dart#L168-L247) dùng singleton, xóa state khi stop nhưng những response in-flight chỉ kiểm tra `_running` ([347–359](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/app_mobile/lib/features/chat/application/chat_controller.dart#L347-L359), [537–544](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/app_mobile/lib/features/chat/application/chat_controller.dart#L537-L544)). Nếu B đã start trước khi response của A về, `_running` lại true: dữ liệu A có thể đè vào state B. [719–737](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/app_mobile/lib/features/chat/application/chat_controller.dart#L719-L737) còn có retry trễ. Đây là **kịch bản race suy ra từ code**, chưa tái hiện bằng Flutter runtime.

**Đề xuất:** gắn generation/session identity cho tất cả thao tác chat khi bắt đầu; hủy hoặc bỏ response/callback khi session đổi. Retry 401 chỉ sử dụng token mới nếu session/account vẫn đúng session ban đầu, kể cả retry trễ và refresh đang chạy. Kiểm thử với `Completer`: A gửi/đọc, logout, B login, trả response A sau cùng; assert B không nhận dữ liệu A và không gửi POST cũ bằng token B.

### 2. Docker image NGINX thiếu `fe_web_admin` trong snapshot feature

[deploy/nginx/Dockerfile:43–52](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/deploy/nginx/Dockerfile#L43-L52) COPY `fe_web_admin/package.json` và `fe_web_admin/package-lock.json`, nhưng `git cat-file -e` xác nhận đường dẫn này không có trong commit feature. Bản checkout sạch không bổ sung thư mục ngoài Git không thể thực hiện bước COPY, do đó build NGINX theo Dockerfile này bị chặn. Có thể người dùng có source ngoài repo — chưa biết môi trường đó.

**Đề xuất:** quyết định có còn triển khai Vue admin cũ hay không; bổ sung source theo cách được phép nếu thực sự cần, hoặc tách/loại stage tương ứng và config admin không còn dùng. Build Docker từ checkout sạch để kiểm chứng; không xóa UI khác tùy tiện.

### 3. NGINX container chưa được cấp source Moodle, WebSocket Moodle chưa có route/service

Trong [deploy/nginx/conf.d/moodle.conf:31–45,98–105](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/deploy/nginx/conf.d/moodle.conf#L31-L45), NGINX đặt docroot `/var/www/moodle/public` và dùng `try_files` trước FastCGI. Nhưng [Compose NGINX volumes:100–109](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/deploy/docker-compose.yml#L100-L109) chỉ mount log; source Moodle chỉ mount vào container Moodle tại [393–395](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/deploy/docker-compose.yml#L393-L395). Image NGINX chỉ copy assets Vue/config. Theo repo, NGINX không thấy các file Moodle ở docroot, nên `try_files` có thể trả 404 trước khi gọi FPM. Chưa chạy container; có thể môi trường bên ngoài bổ sung mount.

README plugin mô tả một WS server riêng và route proxy `/nttchat-ws`, fallback polling nếu WS chưa chạy. Compose snapshot chỉ khai `moodle_php`/`moodle_cron`, không có service WS riêng; Moodle server block chưa có route proxy tương ứng. Vì vậy **không thể coi realtime Moodle đã được triển khai qua Compose hiện tại**; cần test fallback theo môi trường thực tế. Đây là vấn đề hạ tầng, không phải kết luận chất lượng source PHP.

**Đề xuất:** xác minh layout thực tế, mount Moodle public read-only vào NGINX đúng đường dẫn trùng với FPM, kiểm thử static/FastCGI; bổ sung một service WS nội bộ và route proxy đúng origin/path nếu muốn realtime. Không public cổng WS nội bộ hoặc nhầm với Spring `/api/mobile/chat/ws`; chạy non-root, healthcheck/restart, Redis auth, log không lộ token. Kiểm tra extension Redis và tên service Redis trong container. Cần test 2 client, khởi động lại WS/Redis và fallback, không chỉnh PHP nếu không được yêu cầu.

### 4. Mạng Compose trên feature vẫn có bất nhất Redis và lộ cổng demo

[Compose:215,305](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/deploy/docker-compose.yml#L215-L225) đặt `IP_ADDRESS=mariadb`, trong khi [Spring YAML:83–94](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/be-web-admin/src/main/resources/application.yaml#L81-L94) dùng biến đó cho cả Redis và DB. Theo config, Redis sẽ được tìm tại `mariadb:6379` thay vì `redis:6379`. Cổng Redis/DB/worker cũng được publish. Tùy firewall và môi trường mà có thể truy cập từ mạng ngoài; không khẳng định lộ Internet.

**Trạng thái:** thay đổi tách host và bỏ publish mặc định đã được làm trên **working tree Arena**, chưa commit/push và chưa tích hợp vào `8fc6fbc`; chưa test Compose/Java/Flutter end-to-end. Không nhầm các thay đổi này với nội dung feature. Ưu tiên tích hợp có kiểm thử nếu người dùng đồng ý.

### 5. Vé WebSocket Spring có thể ghi vào access log

[Flutter socket:163–167](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/app_mobile/lib/features/chat/data/socket/chat_socket_service.dart#L163-L167) đưa ticket một lần vào query; [NGINX log:32–35](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/deploy/nginx/nginx.conf#L32-L35) log `$request`. Vé dùng một lần và TTL 30 giây giảm ảnh hưởng, không loại bỏ rủi ro log. Chưa chứng minh lộ hay khai thác.

**Đề xuất:** không ghi query của WS và Authorization; kiểm tra cả error log/proxy/APM. Bản thay đổi log đang có trên Arena chưa commit/push. WS Moodle trong README nói gửi vé trong message đầu tiên: không giả định cơ chế hai hệ thống giống nhau.

## P2 — độ tin cậy và bảo mật bổ sung

### 6. Event chat Spring có thể bị mất dù socket vẫn báo kết nối

[ChatEventDispatcher:49–66](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/be-web-admin/src/main/java/com/example/be_web_admin/chat/event/ChatEventDispatcher.java#L49-L66) bỏ event khi queue đầy và chỉ log; registry/event executor là local instance. [ChatController:262–307](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/app_mobile/lib/features/chat/application/chat_controller.dart#L262-L307) dừng polling khi WS connected, kéo bù khi reconnect. Nếu event bị bỏ nhưng socket không đứt, client có thể không cập nhật cho tới lần tải lại khác. Chạy nhiều instance còn cần fan-out; không suy ra đã xảy ra trong demo một instance.

**Đề xuất:** event sequence/cursor, phát hiện gap và đồng bộ REST; outbox/fan-out khi có nhiều instance hoặc polling đối soát định kỳ với giới hạn tải. Test queue đầy và event đảo thứ tự; một worker thread không tự bảo đảm thứ tự commit khi callback các transaction chạy đồng thời.

### 7. Event có payload tin và recipients chụp tại transaction — cần xác định quy tắc sau kick

[MessageService:139–141](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/be-web-admin/src/main/java/com/example/be_web_admin/chat/service/MessageService.java#L139-L141) chụp recipients và nội dung, [dispatcher:54–66](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/be-web-admin/src/main/java/com/example/be_web_admin/chat/event/ChatEventDispatcher.java#L54-L66) gửi bất đồng bộ, registry kiểm tra session nhưng không kiểm tra lại membership conversation. Nếu sự kiện tin đã commit bị chậm trong hàng đợi, sau khi người nhận bị kick vẫn có thể được gửi tin **được tạo khi họ còn là thành viên**. Đây là lỗ hổng so với chính sách yêu cầu chặn mọi delivery sau kick; nếu chính sách cho phép nhận tin đã tồn tại trước kick thì là quyết định sản phẩm. Không khẳng định người bị kick nhận được tin tạo sau kick hay đã có khai thác.

**Đề xuất:** thống nhất chính sách và test race kick/send/dispatch; cân nhắc WS chỉ gửi invalidation không nhạy cảm rồi fetch REST có kiểm tra thành viên, kèm kiểm thử quyền và thứ tự. Event `member.removed` vẫn cần gửi cho người bị kick.

### 8. Idempotency gửi tin và xóa cứng

[MessageService:124–128,158–169](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/be-web-admin/src/main/java/com/example/be_web_admin/chat/service/MessageService.java#L120-L169) trả tin cũ nếu trùng clientMsgId mà không so payload; đồng thời xóa tin là xóa hẳn dòng chứa khóa unique. Nếu response gửi bị mất, tin bị xóa, rồi client gửi lại cùng id, DB không còn dấu idempotency và có thể tạo lại tin. Đây là kịch bản cạnh tranh, chưa chạy MariaDB để tái hiện.

**Đề xuất:** quy định rõ thời gian idempotency; lưu receipt/tombstone không chứa nội dung theo thời hạn và xử lý request cùng khóa nhưng khác body bằng 409. Đánh giá tác động quyền riêng tư/retention; test mất response + xóa + retry và concurrent requests.

### 9. Vue token trong localStorage; cấu hình CSP cần test

[TokenLogin.js:63–99](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/qbank-console-vue3/src/auth/TokenLogin.js#L63-L99) lưu access/refresh bearer trong localStorage: nếu XSS xảy ra, script độc có thể đọc token. Không đồng nghĩa đã tìm thấy XSS. [qbank.conf:111–123](https://github.com/penduricha/project_thesis_ntt/blob/8fc6fbc735f139c9349eef905844fa70b5a9ee50/deploy/nginx/conf.d/qbank.conf#L111-L123) có `add_header` location có thể làm mất header kế thừa. CSP đang được thử `Report-Only` ở working tree Arena, chưa nằm trong feature.

**Đề xuất:** kiểm thử CSP theo app thực tế và xem xét BFF/HttpOnly Secure SameSite cookie kết hợp CSRF, refresh rotation và các race đã biết; không chỉ đổi một cờ mà tuyên bố xong.

## Ranh giới Moodle ↔ Spring/Flutter/Vue

- Nếu Moodle chat và admin chat **cố ý độc lập**, không cần đồng bộ nội dung hay user ID. Document rõ nơi người dùng đăng nhập, loại tài khoản và chat nào thuộc hệ nào.
- Nếu muốn chat thông nhau, đây là **tính năng tích hợp mới**, không phải chỉ đổi host hoặc trỏ client vào endpoint kia: cần hợp đồng API, ánh xạ ID và trạng thái tài khoản, quyền nhóm/khóa/thoát, ngăn trùng/gửi vòng, lưu trữ và lịch sử có thẩm quyền, revoke/logout, bảo vệ dữ liệu và versioning. Không dùng chung token/session chỉ vì cùng tên admin; Redis DB index không phải security boundary.

## Kiểm thử đã làm và chưa làm

- Đã fetch feature, `git diff --name-status`, rà tĩnh Java/Flutter/Vue/deploy và đọc README plugin. Không review source PHP.
- Tại snapshot feature: `npm run test:login`, `npm run test:enrollment-security`, `npm run check:syntax`, `npm run build` pass; dùng node_modules có sẵn cùng lockfile. Các test này **không test chat Moodle, Flutter, Java hoặc LAN**.
- Sandbox không có Docker daemon/client, JDK, Flutter/Dart hay MariaDB trên PATH; chưa chạy build Compose, Spring/JUnit, Flutter tests, integration/handshake thật, kiểm tra thiết bị LAN hoặc test đồng thời 2 client. Static review/race reasoning không thay thế tái hiện thực tế. README plugin có nêu các test riêng; lượt này chưa xác minh độc lập.
