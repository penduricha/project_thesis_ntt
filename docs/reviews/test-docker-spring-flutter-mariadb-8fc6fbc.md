# Kết quả kiểm tra Docker / Spring / Flutter / MariaDB

## Phạm vi

- Mã kiểm tra: snapshot `feature/apply-ui-project-thesis` tại `8fc6fbc735f139c9349eef905844fa70b5a9ee50`; archive riêng, không ghi đè worktree hardening chưa commit.
- Không sửa application, không chạy migration trên CSDL thật, không kiểm thử LAN. Không kiểm tra code PHP.
- Không có kết quả tích hợp end-to-end: các kết quả bên dưới là test SQL cô lập, test Lua Redis hoặc kiểm tra cấu hình/tĩnh.

## Tóm tắt

| Thành phần | Kết quả | Giới hạn |
|---|---|---|
| Docker/Compose | **Bị chặn**: không có CLI, daemon hoặc socket; chưa chạy `docker compose config`, build hay up. | Nguồn feature thiếu `fe_web_admin/package.json` trong khi `deploy/nginx/Dockerfile` có lệnh `COPY` thư mục này. Đây là lỗi đầu vào build được xác nhận tĩnh, chưa có log từ Docker build. |
| Spring/JUnit | **Bị chặn**: chạy `./gradlew test --no-daemon` không tải được Gradle 9.5.1, lỗi SSL handshake. | Chỉ có Java 21 runtime, không có `javac`; Maven Central cũng không truy cập được. Không compile, không có test JUnit nào được chạy; không suy ra Spring pass hay fail. |
| Flutter | **Bị chặn**: không có Flutter/Dart SDK; `pub.dev` và nguồn tải SDK không truy cập được. | Chưa chạy `flutter pub get`, `flutter analyze`, `flutter test` hay build; các race UI/chat trong review trước chưa được tái hiện bằng test. |
| MariaDB | **Một phần pass** với MariaDB **11.8.9 embedded WebAssembly**, DB in-memory độc lập, admin/credential là bảng giả tối thiểu. | Compose dùng **MariaDB 11.4**; chưa chạy server/driver JDBC, migrations trên schema thật, Spring, tranh chấp transaction hay crash recovery. Đây không phải test tương thích/tích hợp MariaDB 11.4. |
| Redis | **Pass** test Lua repo trên Redis **6.2.14** loopback cô lập, sau đó dừng server. | Compose dùng Redis 7; chỉ test primitive, không chứng minh Spring hoặc tính nguyên tử Redis + MariaDB. |

## MariaDB embedded: chi tiết

- Tạo database bộ nhớ với charset `utf8mb4` và 2 bảng giả `ntt_admins`, `ntt_totp_credentials` chỉ gồm khóa chính BIGINT. Chạy `2026-11-18-chat-tables.sql` hai lần: pass. Chạy SQL đề xuất fence, receipt và recovery; recovery chạy lại: pass. Fence/receipt không được khẳng định là idempotent.
- Đã kiểm tra: unique `direct_key`, CHECK type, foreign key owner/member và ngăn xóa conversation khi còn member; unique `(conversation_id, sender_id, client_msg_id)`; ghi/đọc tiếng Việt và emoji; rollback transaction; fence trùng bị từ chối; xóa credential cascade đến receipt/recovery set/code.
- **Quan sát:** sau khi xóa cứng một tin, có thể INSERT lại cùng bộ `(conversation_id, sender_id, client_msg_id)`. Đây là hành vi SQL thực tế làm rõ rủi ro idempotency sau xóa; chưa tái hiện qua HTTP/service hoặc kết luận policy nghiệp vụ.
- Bảng giả không chứng minh kiểu dữ liệu, dữ liệu cũ hay migration của schema thực tế tương thích. Embedded không có network listener, xác thực/GRANT, lưu bền thực tế hay JDBC.

### Tái chạy test SQL cô lập

Cần Node >=22.6, quyền truy cập npm; lệnh dưới tải gói bên thứ ba vào `/tmp`, không dùng database bên ngoài. `<snapshot>` phải là checkout/archive đúng commit. Không trỏ lệnh nào vào CSDL thật.

```bash
mkdir -p /tmp/ntt-mariadb-wasm
npm install --prefix /tmp/ntt-mariadb-wasm --no-audit --no-fund --ignore-scripts @adrianfalleiro/mariadb-wasm@0.1.2
cp docs/reviews/test-mariadb-embedded.mjs /tmp/ntt-mariadb-wasm/check.mjs
node /tmp/ntt-mariadb-wasm/check.mjs /path/to/snapshot/be-web-admin/sql
```

## Redis: chi tiết

`src/test/redis/enrollment_generation_test.py`: pass, bao gồm 100 cuộc đua concurrent. `mobile_takeover_swap_test.py`: pass các trường hợp stale, replay, expiry, proof và 50 cuộc đua. Server test bind `127.0.0.1`, không bật persistence, đã dừng. Đây không phải test login/2FA tích hợp.

## Cần làm tiếp trên máy có toolchain và môi trường test riêng

1. Chốt/bổ sung nguồn `fe_web_admin` hoặc điều chỉnh build theo quyết định dự án; chạy `docker compose config`, build và khởi động trên Docker test tách biệt. Không dùng secrets/volume production.
2. Chạy test Gradle/JUnit với JDK 21 đầy đủ, truy cập Gradle/Maven; báo riêng compile, unit và integration. Sau đó kiểm thử Spring + MariaDB 11.4 + Redis 7 thật, bao gồm các giao dịch, race, idempotency sau xóa và Redis/DB failure.
3. Cài Flutter/Dart tương thích `app_mobile/pubspec.yaml`, lấy dependency, chạy analyze/test/build; thêm test tái hiện chuyển tài khoản trong lúc request/token refresh đang chạy và mất event khi WebSocket vẫn kết nối.
4. Chỉ sau khi các bước trên pass mới kiểm thử client thực và LAN. Các thay đổi hardening đang nằm ở worktree khác với snapshot feature, cần tích hợp và kiểm thử riêng trước khi coi là đã áp dụng.
