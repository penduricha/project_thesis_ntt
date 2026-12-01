# AI claim fencing — source WIP, chưa triển khai

## Đã thay đổi

`server-ai-worker` tạo UUID riêng cho từng lần claim `pending -> running`. Mọi update từ worker cho thành công, thất bại, retry, requeue và shutdown đều kiểm tra status **và** token. Sweeper lặp điều kiện thời gian + số lần thử ngay trong UPDATE; không dùng snapshot cũ để thu hồi lượt mới. Sau claim, worker đọc lại row và kiểm token thay vì dùng attempt count từ snapshot pending.

`AiTaskCommitter` là một Spring bean riêng với `@Transactional`: UPDATE thành công có điều kiện trước, rồi insert/flush suggestions trong cùng transaction; lỗi insert/commit phải rollback cả hai. Chỉ sau khi phương thức transactional trả về thành công mới publish sự kiện. Lượt cũ không ghi suggestions, kết quả, NL cache hoặc sự kiện khi mất claim. Status endpoint đọc MariaDB thay vì cache Redis không có thứ tự. Queue và Pub/Sub vẫn best-effort: crash sau DB commit có thể làm mất event, caller cần polling/đối soát; chưa có outbox. Redis NL cache không phải authorization hay nguồn trạng thái task.

## Migration và rollout — chưa chạy

`be-web-admin/sql/2026-12-01-ai-claim-fencing.sql` thêm nullable `claim_token`. Phải backup, kiểm schema/quyền, thử migration/rollback trên bản sao đúng phiên bản MariaDB; cột DDL không transactional. DBA phải grant thêm `UPDATE(claim_token)` cho tài khoản worker trên **schema thật**, không cấp toàn bảng. Kiểm `SELECT`, UPDATE từng cột và INSERT suggestions trong staging; production cần `ddl-auto=validate`/migrations được duyệt.

Dừng tiếp nhận task, dừng **toàn bộ worker cũ** và đợi chúng thực sự thoát trước khi migration/start worker mới. Không rolling deploy lẫn code cũ và mới: worker cũ không kiểm token và có thể ghi đè/insert. Sau khi worker cũ ngừng, đối soát task `running` có token null và hàng đợi; chỉ requeue/fail theo chính sách sau khi xác nhận không còn worker cũ. Không tự thay dữ liệu/volume hoặc cấp quyền. Rollback về code cũ làm mất bảo vệ: dừng worker, drain, đánh giá dữ liệu và dùng kế hoạch rollback đã thử, không chạy lẫn phiên bản.

Có hai cây worker trong repo: triển khai/Compose ở đây dùng `server-ai-worker`; **`be-server-ai` chưa được port** và không được chạy song song như worker production. Các kết quả/suggestions đã sai trước khi áp dụng không tự được sửa. Chưa xử lý outbox/đảm bảo delivery, aggregate AI concurrency hay các vấn đề hạ tầng khác.

## Bằng chứng và giới hạn

- SQL trích từ `AiTaskRepository` và migration được test trong MariaDB WASM 11.8 trên schema tối giản: A bị thu hồi, B claim, A bị từ chối mọi update; sweep cũ không thu hồi retry mới; rollback khi insert trùng và commit thành công. Đây là các xen kẽ có kiểm soát, **không** phải JDBC/Spring, production MariaDB 11.4, nhiều tiến trình hoặc kiểm quyền.
- Eclipse JDT compile các file processor/dispatcher/repository/committer với dependency **stub**, không phải compile Spring thật; parser Java kiểm cú pháp các file đổi. JUnit mock đã thêm nhưng chưa chạy được. Cần chạy Gradle/JUnit và test tích hợp MariaDB/Redis/Spring thật: transaction rollback khi commit lỗi, stale worker/sweeper, crash, timeout, cancellation, retry, event mất, startup với schema thiếu/grant thiếu, 2+ worker, đồng bộ rollout và rollback.
