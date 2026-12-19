# local_nttchat — chat đơn, chat nhóm và chat thời gian thực cho Moodle 5.3 (NTTU)

Plugin xây **trên** hệ thống nhắn tin có sẵn của Moodle (`core_message`), không thay thế nó. Tin nhắn nằm trong cùng
bảng `mdl_messages` / `mdl_message_conversations` của lõi nên quyền riêng tư, chặn người dùng, báo cáo, sao lưu và
xoá dữ liệu cá nhân vẫn do lõi lo. Plugin thêm:

| Tính năng | Cách làm |
|---|---|
| **Trang chat toàn màn hình** (`/local/nttchat/chat.php`) | Giao diện như app nhắn tin: danh sách hội thoại bên trái (tìm kiếm, lọc Tất cả / Chat đơn / Nhóm, chấm online, số tin chưa đọc), khung tin nhắn bên phải (bong bóng, gom theo ngày, "đang gõ…", gửi lạc quan, gửi lại khi lỗi, nút tải tin cũ). Biểu tượng tin nhắn trên thanh trên và mục **Chat** trong menu tài khoản đều mở trang này. |
| **WebSocket** | Máy chủ WebSocket viết bằng PHP thuần (`cli/ws_server.php`, không cần Composer). Tin mới, "đang gõ", hội thoại mới hiện **ngay** (vài mili-giây) mà không phải hỏi máy chủ liên tục. Mất WebSocket thì tự quay về hỏi Redis vài giây một lần và tự nối lại. |
| Chat đơn (1-1) | Chat đơn của lõi. Tìm người theo bộ tìm kiếm của lõi (mặc định chỉ thấy người cùng khoá học). |
| Chat nhóm do người dùng tạo | Tạo nhóm, đổi tên, thêm / xoá thành viên, rời, giải tán — ngay trong trang chat (hoặc trang **Nhóm chat** `/local/nttchat/index.php`). Mỗi nhóm là một hội thoại nhóm của lõi. |
| Phòng chat theo khoá học (tự động) | Mỗi khoá học có một phòng nhóm, thành viên đi theo danh sách ghi danh. |
| Thông báo tin mới | Thông báo nổi bấm được để mở đúng cuộc chat và số tin chưa đọc trên biểu tượng tin nhắn. |

Không có bảng riêng trong MariaDB. Gỡ plugin chỉ cần gỡ thư mục; nâng cấp Moodle không mất dữ liệu chat.

## Kiến trúc thời gian thực

```
 Trình duyệt ──(1) AJAX: gửi tin (core_message, đủ kiểm tra quyền)──▶ PHP / MariaDB
      ▲                                                                   │ sự kiện message_sent
      │                                                                   ▼
      │                                        observer: ghi hộp thư Redis + PUBLISH kênh  nttchat:ws
      │                                                                   │
      └──(2) WebSocket: sự kiện tin mới / đang gõ ◀── cli/ws_server.php ◀──┘  (SUBSCRIBE)
```

- **Gửi tin vẫn đi qua AJAX của Moodle**, không đi qua WebSocket. Nhờ vậy mọi kiểm tra quyền, chặn người dùng và
  định dạng của lõi giữ nguyên; WebSocket chỉ **đẩy sự kiện xuống**.
- Trình duyệt xin một **vé** ký HMAC-SHA256 qua AJAX (cần đăng nhập + sesskey), sống 60 giây, dùng đúng một lần, rồi
  gửi vé ở tin nhắn đầu tiên của WebSocket. Máy chủ WebSocket không đọc phiên Moodle và **không đụng MariaDB**
  sau khi khởi động, nên chạy lâu ngày không lo MariaDB cắt kết nối.
- Mỗi người chỉ nhận sự kiện của chính mình (kênh theo id người dùng). Đăng xuất, khoá hoặc xoá tài khoản sẽ cắt
  kết nối ngay.
- Máy chủ kiểm tra `Origin`, giới hạn kích thước khung, số kết nối, và đóng kết nối không xác thực sau 10 giây.

## Cài đặt

1. Chép thư mục này vào `public/local/nttchat/`.
2. Từ thư mục gốc Moodle (nơi có `admin/`, `public/`):
   ```bash
   php admin/cli/upgrade.php --non-interactive
   php admin/cli/purge_caches.php
   ```
   Phòng chat theo khoá học của các khoá đã có do tác vụ định kỳ `sync_course_rooms` dựng (mỗi giờ). Muốn dựng ngay:
   `php admin/cli/scheduled_task.php --execute='\local_nttchat\task\sync_course_rooms'`.
3. Bảo đảm **Site administration → Advanced features → Enable messaging** đang bật.
4. Cấu hình Redis (mục dưới) và chạy máy chủ WebSocket (mục sau nữa).

Không làm bước 4 thì chat vẫn dùng được: trang chat tự làm mới vài giây một lần.

### Redis

Cấu hình Redis nằm trong `config.php` của Moodle, **mật khẩu thì không**. `config.php` của repo đọc mật khẩu từ
`config.local.php` (cùng thư mục, đã `.gitignore`, mẫu ở `config.local.php.example`) hoặc từ biến môi trường
`MOODLE_REDIS_PASS` (biến môi trường được ưu tiên):

```php
// config.local.php  (KHÔNG commit)
return [
    'dbpass'     => '<mật-khẩu-mariadb>',
    'redis_pass' => '<mật-khẩu-redis>',
];
```

Nếu `config.php` của bạn còn mật khẩu viết thẳng, chạy một lần từ thư mục gốc Moodle (xem `--dry-run` trước nếu muốn):
`php migrate_config_secrets.php`. Script chuyển mật khẩu sang `config.local.php` (quyền 600) và sửa `config.php`; nó không in
mật khẩu ra màn hình. Mật khẩu cũ vẫn còn trong lịch sử git, nên hãy đổi mật khẩu MariaDB và Redis.

Khối cấu hình trong `config.php`, đặt trước dòng `require_once(__DIR__ . '/lib/setup.php');`:

```php
// Chat (plugin local_nttchat): hộp thư thông báo + kênh pub/sub cho WebSocket.
$CFG->local_nttchat_redis = [
    'host'    => '127.0.0.1',
    'port'    => 6379,
    'user'    => 'default',
    'pass'    => $nttsecret('MOODLE_REDIS_PASS', 'redis_pass'),   // hàm đọc bí mật có sẵn ở đầu config.php
    'db'      => 3,            // DB 1 = Spring (be-web-admin), DB 2 = ai-worker (deploy/docker-compose.yml): không dùng lại.
    'prefix'  => 'nttchat:',
    'timeout' => 0.3,
];

// (Tuỳ chọn) lưu phiên đăng nhập Moodle trong Redis.
$CFG->session_handler_class = '\core\session\redis';
$CFG->session_redis_host = '127.0.0.1';
$CFG->session_redis_port = 6379;
$CFG->session_redis_database = 4;   // khác DB của Spring (1), ai-worker (2) và chat (3)
$CFG->session_redis_prefix = 'mdlsess_';
$CFG->session_redis_auth = $nttsecret('MOODLE_REDIS_PASS', 'redis_pass');
```

Phía Moodle cần PHP extension `redis` (`php -m | grep redis`) để ghi sự kiện. Máy chủ WebSocket tự nói giao thức
Redis nên không cần extension. Nếu Redis tắt hoặc không cấu hình, **gửi và nhận tin vẫn bình thường** (chỉ mất
cập nhật tức thì).

### Máy chủ WebSocket

Chạy thử (một cửa sổ dòng lệnh riêng, từ thư mục gốc Moodle):

```bash
php public/local/nttchat/cli/ws_server.php --verbose
# WebSocket: đang nghe 127.0.0.1:8081
```

Kiểm tra nhanh: `curl http://127.0.0.1:8081/health` trả về `{"ok":true,"redis":true,...}`. Mở trang chat, chip ở
đầu danh sách hội thoại có ba trạng thái: **Tự làm mới** (chưa có WebSocket, trang hỏi tin mới vài giây một lần; rê
chuột vào chip để xem giải thích), **Đang nối lại**, và **Trực tiếp** (tiếng Anh: *Auto-refresh* / *Reconnecting* /
*Live*) khi đã nối được. Trang *Site administration → Plugins → Local plugins → NTT chat groups* cũng hiện trạng thái
máy chủ và Redis.

Tuỳ chọn dòng lệnh: `--host`, `--port` (mặc định 127.0.0.1:8081), `--origin=https://lms.example.com`,
`--max-connections` (mặc định 900; giới hạn `select()` của hệ điều hành khoảng 1000), `--pidfile`, `--verbose`.

Nên chạy bằng **cùng tài khoản hệ điều hành với web server** (vd. `sudo -u www-data`), vì Moodle ghi cache vào dataroot.

#### Chạy thường trực bằng systemd (Linux)

`/etc/systemd/system/nttchat-ws.service`:

```ini
[Unit]
Description=NTT chat WebSocket (Moodle)
After=network.target redis-server.service mariadb.service

[Service]
User=www-data
WorkingDirectory=/var/www/moodle
ExecStart=/usr/bin/php public/local/nttchat/cli/ws_server.php
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now nttchat-ws
journalctl -u nttchat-ws -f
```

Sau khi nâng cấp plugin hoặc đổi cài đặt WebSocket: `sudo systemctl restart nttchat-ws`.

#### Sản xuất: đưa WebSocket ra HTTPS (wss://)

Trang HTTPS chỉ được nối `wss://`. Đặt máy chủ WebSocket sau reverse proxy cùng tên miền (giữ nó nghe trên
127.0.0.1) rồi điền **WebSocket URL** trong cài đặt plugin, ví dụ `wss://lms.example.com/nttchat-ws`.

nginx:

```nginx
location /nttchat-ws {
    proxy_pass http://127.0.0.1:8081;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_read_timeout 120s;   # lớn hơn chu kỳ ping (25 giây)
}
```

Apache (cần `a2enmod proxy proxy_wstunnel`):

```apache
ProxyPass        /nttchat-ws ws://127.0.0.1:8081
ProxyPassReverse /nttchat-ws ws://127.0.0.1:8081
```

Nếu proxy ở máy khác, đặt **Bind address** là địa chỉ nội bộ và chặn cổng 8081 từ ngoài bằng tường lửa.

## Cài đặt trong Moodle

*Site administration → Plugins → Local plugins → NTT chat groups*:

| Cài đặt | Ý nghĩa |
|---|---|
| Message icon opens the chat page | Biểu tượng tin nhắn trên thanh trên mở trang chat mới (tắt để giữ ngăn kéo của Moodle). |
| Real-time new message alerts | Bật thông báo tin mới + số chưa đọc (cần Redis). |
| Poll interval | Chu kỳ hỏi tin mới khi không có WebSocket (giây, mặc định 4). |
| WebSocket enabled / URL / Bind address / Port / Allowed origins / Max connections | Xem mục "Máy chủ WebSocket". Để trống URL thì tự suy ra từ `wwwroot` + cổng. |
| Automatic course chat rooms | Phòng chat theo khoá học. |
| Max members per group / Max groups per user | Giới hạn nhóm do người dùng tạo. |

## Quy ước phân quyền (nhóm do người dùng tạo)

- Chỉ **chủ nhóm** đổi tên, thêm/xoá thành viên, giải tán nhóm. Thành viên nào cũng rời được.
- Chủ nhóm rời đi thì quyền chuyển cho người vào nhóm sớm nhất; hết người thì nhóm bị xoá.
- Chỉ thêm được người mà chính họ cho phép nhận tin (cài đặt quyền riêng tư và danh sách chặn của lõi).
- Quyền `local/nttchat:creategroup` (mặc định cho mọi người dùng đã đăng nhập, trừ khách) cũng quyết định ai thấy
  trang chat.

## Phòng chat tự động theo khoá học

- Mỗi khoá học có **một** phòng chat nhóm khi có từ **2 người** ghi danh trở lên. Tên phòng = tên khoá học.
- Thành viên = người **ghi danh còn hiệu lực** (không tạm ngưng, chưa hết hạn) và tài khoản đang hoạt động
  (không bị khoá, không bị xoá, không phải khách). Ghi danh, huỷ ghi danh, tạm ngưng, đổi tên hay xoá khoá học
  đều cập nhật phòng ngay (bằng sự kiện).
- Tác vụ định kỳ `local_nttchat\task\sync_course_rooms` (mỗi giờ, phút 23) bắt các trường hợp không có sự kiện:
  ghi danh hết hạn theo thời gian, tài khoản bị khoá/mở khoá; đồng thời dọn phòng mồ côi. Cần cron của Moodle
  chạy (`php admin/cli/cron.php`).
- Phòng **chỉ đọc** với người dùng: không đổi tên, thêm, bớt, giải tán hay rời được; danh sách thành viên do
  ghi danh quyết định.
- Nhận biết trong CSDL: `message_conversations.component = 'local_nttchat'` và `itemid = 0`; `contextid` là
  ngữ cảnh khoá học. Nhóm do người dùng tạo luôn có `itemid` > 0 nên hai loại không lẫn nhau.
- Tắt: cài đặt *Automatic course chat rooms* (phòng đã có giữ nguyên, chỉ ngừng đồng bộ).

## Xử lý sự cố

| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Chip hiện "Đang nối lại…" mãi | Máy chủ WebSocket chưa chạy (`curl http://127.0.0.1:8081/health`), sai cổng, hoặc trang HTTPS mà URL là `ws://` (phải `wss://` qua proxy). |
| Console báo `403` khi nối | `Origin` không khớp: thêm địa chỉ trang vào *Allowed origins* hoặc `--origin=`. Dùng `127.0.0.1` thay `localhost` (hoặc ngược lại) cũng làm lệch Origin. |
| Có Live nhưng tin vẫn chậm vài giây | Redis chưa cấu hình phía Moodle (thiếu extension `redis` hoặc `$CFG->local_nttchat_redis`). `/health` phải báo `"redis":true`. |
| Cài đặt plugin báo máy chủ WS tắt dù đang chạy | Moodle hỏi `127.0.0.1:<cổng>` từ chính máy chạy Moodle; kiểm tra cổng trong cài đặt khớp `--port`. |
| `php -S` chạy chậm khi nhiều người dùng | Máy chủ dựng sẵn của PHP chỉ xử lý một yêu cầu một lúc: đặt `PHP_CLI_SERVER_WORKERS=6` trước lệnh, hoặc dùng nginx/Apache + PHP-FPM. |

## Kiểm thử đã chạy

Trên Moodle 5.3 + MariaDB + Redis thật (phiên bản 1.2.0; giao diện React 1.3.0 xem phần cuối):

- 23 kiểm tra giao thức WebSocket bằng socket thô: Origin lạ / thiếu Origin bị 403, bắt tay đúng
  `Sec-WebSocket-Accept`, vé ký sai / hết hạn / dùng lại bị từ chối, chưa xác thực thì bị đóng, ping–pong, mỗi
  người chỉ nhận sự kiện của mình, khung quá lớn / không mask / nhị phân / UTF-8 hỏng bị đóng đúng mã, tin phân
  mảnh được ghép, kick khi đăng xuất, không xác thực thì bị cắt sau 10 giây.
- 21 kiểm tra trình duyệt (Chromium, hai người dùng): kết nối Live, tin tới người nhận trong vài mili-giây, huy hiệu
  chưa đọc, "đang gõ", 5 tin liên tiếp đúng thứ tự, tắt máy chủ WebSocket thì tin vẫn tới (chế độ dự phòng) rồi tự
  nối lại khi máy chủ chạy lại, tạo nhóm và nhóm hiện ở người nhận, giao diện di động.
- 6 kiểm tra cắt kết nối: sự kiện đăng xuất của Moodle chỉ cắt đúng phiên đó (phiên khác của cùng người dùng và người
  dùng khác giữ nguyên); khoá tài khoản cắt mọi phiên của người đó.

## Giao diện React (Moodle 5.3, từ phiên bản 1.3.0)

Trang chat (`chat.php`) và trang Nhóm chat (`index.php`) là hai component React chạy bằng cơ chế ESM/React có sẵn
của Moodle 5.3, **không** dùng bundler riêng và không còn module AMD `chat`/`groups`.

| Thành phần | Vị trí |
|---|---|
| Nguồn TypeScript | `js/esm/src/` — `chat/` (trang chat), `groups/` (trang nhóm), `ui/` (ô chọn người, icon), `host.ts` (cầu nối Moodle), `strings.ts`, `types.ts`, `util.ts` |
| Bản build (được commit) | `js/esm/build/` — mỗi file `.ts`/`.tsx` thành một module `.js` (production), `.dev.js` và `.dev.js.map` (developer). Các file import nhau bằng đường dẫn tương đối, Moodle phục vụ chúng qua import map |
| Điểm gắn | `templates/chat.mustache` và `templates/groups.mustache` chỉ có một `div` với `data-react-component` + `data-react-props` (JSON do `chat.php` / `index.php` dựng) |
| Chuỗi ngôn ngữ | `chat.php` / `index.php` nạp bằng `strings_for_js` **đúng danh sách** trong `js/esm/src/strings.ts` (`CHAT_STRINGS`, `GROUPS_STRINGS`). Thêm khoá mới thì sửa cả hai nơi; thiếu khoá thì React tự hỏi máy chủ nhưng trang sẽ chậm hơn |
| Giữ nguyên dạng AMD | `amd/src/realtime.js` (thông báo nổi + số chưa đọc), `socket.js` (WebSocket), `navicon.js` (biểu tượng trên thanh trên). Giao diện React dùng `realtime` và `socket` qua `js/esm/src/host.ts` |

Sau khi sửa file trong `js/esm/src/`, dựng lại từ thư mục gốc Moodle:

```
npm install            # lần đầu
npx grunt esm          # sinh tsconfig.aliases.json và dựng mọi component ESM
```

`grunt esm` dựng **tất cả** component của Moodle; chỉ lấy `js/esm/build/` của plugin này vào git
(`git add -f`, vì `.gitignore` gốc bỏ qua thư mục `build/`). Sau khi cập nhật plugin, chạy
`php admin/cli/upgrade.php` và `php admin/cli/purge_caches.php`.

Hành vi đáng biết:
- Quyền gửi tin lấy từ `cansendmessagetoconversation` của lõi: bị chặn / sai cài đặt riêng tư thì ô nhập bị khoá và
  có dòng giải thích; lỗi gửi hiện đúng lý do do lõi trả về (kèm nút gửi lại khi còn được phép gửi).
- Mở `chat.php?id=<id>` cho hội thoại chưa nằm trong danh sách vẫn mở được (lấy bằng `core_message_get_conversation`).
  Sự kiện `document` `nttchat:open` (do `realtime.js` bắn khi bấm thông báo nổi) mở đúng hội thoại ngay trên trang.
- Nhóm hội thoại không do plugin quản lý (tạo ở nơi khác của Moodle) vẫn hiện ở tab **Nhóm**, nhưng chi tiết không có
  nút rời / đổi tên / giải tán.
- Cài đặt "Message icon opens the chat page" tắt: trang Nhóm chat không có `chat.php` để chuyển tới nên mở ngăn kéo
  tin nhắn của lõi (`core_message/message_drawer_helper`).
- Bộ lọc nhóm trên trang Nhóm chat chạy trong trình duyệt, bỏ dấu tiếng Việt, không gọi máy chủ.
- Thanh tab Tất cả / Cá nhân / Nhóm đúng mẫu ARIA (mũi tên, Home, End), có `tabpanel` gắn nhãn.

Kiểm thử trình duyệt trên Moodle đang chạy thật: từ thư mục gốc repo
`PLAYWRIGHT_MODULE=… NTT_USER_A=… NTT_USER_B=… NTT_NAME_B="…" NTT_PASSWORD=… node deploy/tests/test-nttchat-react.mjs`
(xem phần đầu file để biết đủ biến môi trường). Bài này gửi một tin thật nên chỉ chạy trên Moodle thử.
`deploy/tests/test_moodle_compose_http.py` kiểm tra thêm rằng hai trang dựng đúng điểm gắn React và import map trỏ tới
module có thật.
