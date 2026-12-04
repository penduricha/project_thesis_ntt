# Theme NTT (`theme_ntt`)

Giao diện Moodle 5.3: xanh thương hiệu `#004b87`, chữ Be Vietnam Pro, bo góc 8px (thẻ 12px),
nền nội dung trung tính và viền phân tách, thanh trên cùng xanh đặc.

Đây là **theme con của Boost**. Không sửa PHP nghiệp vụ Moodle: theme bổ sung SCSS, fonts, template, các React island
và renderer trình bày hồ sơ. Phân quyền, dữ liệu, liên kết và handler vẫn do Moodle xử lý.

## Cài đặt

Chép thư mục này vào `moodle/public/theme/ntt` (hoặc `git apply` bản patch đi kèm). Chạy các lệnh sau từ thư mục gốc `moodle/` (không phải `moodle/public/`):

```bash
php admin/cli/upgrade.php --non-interactive      # đăng ký plugin theme_ntt (hoặc vào Site administration > Notifications)
php admin/cli/cfg.php --name=theme --set=ntt     # bật theme (hoặc Site administration > Appearance > Themes > Theme selector)
php admin/cli/purge_caches.php                   # xoá cache CSS để Moodle biên dịch lại SCSS
```

Trong lúc chỉnh SCSS, bật **Site administration > Appearance > Themes > Theme settings > Theme designer mode**, mỗi lần tải trang
Moodle biên dịch lại SCSS, không cần xoá cache. Nhớ tắt khi chạy thật vì rất chậm.

## Cấu trúc

| Tệp | Vai trò |
|---|---|
| `config.php`, `lib.php`, `version.php` | Khai báo theme con (parents = Boost), ghép SCSS. Không có nghiệp vụ. |
| `scss/pre.scss` | **Bảng màu và biến**. Chạy trước Bootstrap. Muốn đổi màu hay cỡ chữ thì sửa ở đây. |
| `scss/post.scss` | Danh sách import các tệp ghi đè trong `scss/ntt/`. |
| `scss/ntt/_tokens.scss` | Biến CSS `--ntt-*` (có bản chế độ tối). |
| `scss/ntt/_fonts.scss` | `@font-face` Be Vietnam Pro (tập `vietnamese`, `latin`, `latin-ext`; đậm 400/500/600/700). |
| `scss/ntt/_navbar.scss` | Thanh trên cùng xanh đặc, menu thả xuống. |
| `scss/ntt/_drawers.scss` | Thanh bên trái (chỉ mục khoá học) và phải (block). |
| `scss/ntt/_buttons.scss`, `_cards.scss`, `_forms.scss`, `_tables.scss`, `_feedback.scss`, `_page.scss` | Thành phần dùng chung. |
| `scss/ntt/_question.scss` | Ngân hàng câu hỏi: bảng danh sách, xem trước câu trắc nghiệm (đáp án đúng/sai). |
| `scss/ntt/_quiz.scss` | Trang làm bài quiz + xem lại: thanh điều hướng câu hỏi (5 trạng thái), đồng hồ đếm ngược, đáp án, đánh dấu đúng/sai, thanh nút cuối trang. |
| `scss/ntt/_surfaces.scss` | Nền trung tính và border cho quiz, khoá học, bảng và thành phần dùng chung; giữ trạng thái nghiệp vụ, focus và kéo thả. |
| `scss/ntt/_login.scss` | Trang đăng nhập: thẻ ở giữa trang, ô nhập, nút, thông báo lỗi. |
| `templates/core/login_layout.mustache` | Ghi đè khung trang đăng nhập: bỏ nửa trái (ảnh nền, khung "Welcome to Moodle", số liệu), chỉ còn một thẻ biểu mẫu. Chỉ là HTML, biểu mẫu `core/loginform` giữ nguyên. |
| `fonts/be-vietnam-pro/` | Phông (giấy phép OFL 1.1, xem `OFL.txt` và `thirdpartylibs.xml`). |
| `settings.php` | Trang cài đặt: màu thương hiệu, SCSS thô (để chỉnh nhanh mà không sửa tệp). |

## Bấm chuột không làm giao diện đổi (`:active` và focus do chuột)

Theme chỉ có hai trạng thái thị giác là "thường" và "hover". Bấm/giữ chuột trông y hệt hover: không đổi
màu, không nhảy xuống, không hiện vòng xanh. Phần này nằm ở `scss/ntt/_no-active.scss` (import cuối
cùng trong `post.scss`) và `_buttons.scss`.

Có hai nguồn "nháy" khi bấm, xử lý riêng:

| Nguồn | Ai gây ra | Cách xử lý |
| --- | --- | --- |
| `:active` | Bootstrap (nút, mục menu, danh sách, ô chọn, thanh trượt), Moodle (nút Atto), Design System (`.mds-*`) | Gán biến `--bs-btn-active-*` = `--bs-btn-hover-*` (nút); đặt `:active` = giá trị hover (các phần còn lại); token `--mds-*-active/pressed` trỏ về token hover |
| `:focus` do chuột | Moodle vẽ vòng 4px và nền sáng dưới liên kết trên `:focus` (không phải `:focus-visible`) nên bấm chuột cũng hiện | Chỉ chặn `:focus:not(:focus-visible)`: **bàn phím vẫn giữ nguyên vòng focus** |

Lưu ý khi sửa tiếp:

- Bootstrap vẽ `:active` bằng `var(--bs-btn-active-bg)`, **không** đọc `--bs-btn-bg`. Gán `--bs-btn-bg` trong
  `:active` là vô tác dụng (nút vẫn nháy về màu gốc rồi tối lại). Phải gán chính biến `*-active-*`.
- Nút có màu hover đặt trực tiếp bằng thuộc tính (không qua biến) thì phải đặt thêm biến `--bs-btn-hover-*`
  cho khớp, nếu không `:active` sẽ lệch khỏi hover (xem `.btn-link`, `.btn-icon` trong `_buttons.scss`).
- Trong quy tắc của chính theme, dùng `:focus-visible` thay `:focus` cho kiểu "giống hover", nếu không nền
  hover sẽ "dính" sau khi bấm.
- `.active`, `.show`, `[aria-current]`, `[aria-selected]` là trạng thái **đang chọn**, không phải phản hồi khi
  nhấn: giữ nguyên, kể cả `.dropdown-item.active` (nền xanh đặc).
- `.visually-hidden-focusable` (liên kết "bỏ qua nội dung") và ô nhập văn bản (`.form-control`) vẫn giữ
  `:focus` vì chúng cần cho người dùng bàn phím / để biết đang gõ ở đâu.

Cách kiểm: biên dịch SCSS rồi, trên trang mẫu dùng CSS đó, rê chuột rồi nhấn giữ từng phần tử và so
`getComputedStyle` (màu nền, chữ, viền, bóng, filter, gạch chân) giữa hai trạng thái. Kết quả hiện tại:
0/68 phần tử mẫu đổi khi nhấn, cả chế độ sáng và tối.

## Cách hoạt động

Moodle 5.3 dựng màu từ bộ token Design System (`$mds-color-*`). Boost đọc token này để ra `$primary`, `$success`, `$gray-*`
của Bootstrap, nên `pre.scss` chỉ cần đè token (mọi biến đều có `!default`, nên trang cài đặt vẫn đè được). Phần
`scss/ntt/*` chỉ làm những chỗ đổi token không đủ (thanh trên, nút phụ dạng viền, huy hiệu nhạt, đáp án câu hỏi...).

Bảng đối chiếu thiết kế sang Moodle:

| Thiết kế (`:root`) | Moodle |
|---|---|
| `--primary #004b87` | `$mds-color-blue-500` (→ `$primary`, liên kết, nút chính) |
| `--primary-hover #003a69` | `$mds-color-blue-600`, nút hover (`$btn-hover-bg-shade-amount: 22%`) |
| `--primary-soft #e8f1fa` | `$mds-color-blue-50`, biến `--ntt-primary-soft` |
| `--text #1b2a41` / `--text-muted #5b6b82` | `$mds-color-gray-900` / `gray-600` |
| Nền `#f7f7f7` / viền `#d8d8d8` / viền mạnh `#8596ad` | `gray-100` / `gray-300` / `gray-500` |
| `--danger-strong #a51818` | `$mds-color-red-500` (→ `$danger`) |
| `--success-strong #166534` | `$mds-color-green-500` (→ `$success`) |
| `--warning-strong #9a5b00` | `$mds-color-yellow-700` (chữ cảnh báo: `yellow-800`) |
| `--radius 8px`, thẻ 12px | `$border-radius`, `$card-border-radius` |

## Trang đăng nhập

Moodle 5.3 mặc định chia đôi màn hình: nửa trái là ảnh nền + khung chào mừng, nửa phải là biểu mẫu. NTT bỏ nửa trái và đặt
biểu mẫu trong một thẻ ở giữa trang (cùng layout dùng cho quên mật khẩu, đăng ký, MFA nên các trang đó cũng đổi theo).
Trang không có ảnh hay biểu tượng nào; chỉ khi quản trị đặt logo cho site thì logo đó mới hiện phía trên tiêu đề. Sau khi thêm/đổi template phải xoá cache
(`php admin/cli/purge_caches.php` từ thư mục `moodle/`, hoặc `php ../admin/cli/purge_caches.php` từ `moodle/public/`) để Moodle nạp lại template.

## Đổi màu nhanh, không sửa tệp

Site administration > Appearance > Themes > NTT: ô **Màu thương hiệu** đổi `$primary`; **SCSS thô khởi tạo** dùng để đè
token, ví dụ `$mds-color-blue-500: #0b5cab;`. Sau khi lưu Moodle tự xoá cache CSS.

## Chế độ tối

Boost 5.3 có chế độ tối (`data-bs-theme="dark"`); các quy tắc của NTT dùng biến `--ntt-*` và `--bs-*` nên theo được chế độ này.
Thanh trên cùng giữ màu thương hiệu ở cả hai chế độ.

## Gỡ theme

Đổi theme về Boost (`php admin/cli/cfg.php --name=theme --set=boost`), rồi gỡ plugin ở Site administration > Plugins >
Plugins overview. Vì theme chỉ có SCSS, không có bảng dữ liệu nào cần dọn.

### Course drawer: React enhancement

On Moodle 5.3, the Boost course index controls template is overridden by NTT to add the optional
`theme_ntt/DrawerCurrent` React island. It reads Moodle's `pageitem` and displays the current
activity/section name. It never takes ownership of the tree, events, links, editing or drawer state;
if the module cannot load, Moodle's original navigation and the CSS-only current-page marker remain.
The close button, collapse-all control and Mustache JS initializer remain Boost's originals. Recheck
this template against Boost on Moodle upgrades.

The source is `js/esm/src/DrawerCurrent.tsx`, with production/developer builds in `js/esm/build`.
Moodle Grunt is the canonical builder. The checked-in assets were built with esbuild 0.25.12 and
external `react`, `react/jsx-runtime` and `react/jsx-dev-runtime`, the same approach as the chat React
island. After changing template/SCSS/JS, purge Moodle caches. Browser fixture:
`deploy/tests/test-moodle-drawer-react.mjs`; CI also exercises a disposable Moodle course drawer.

### Trang hồ sơ cá nhân: React + Moodle profile tree

Trên `/user/profile.php` theme thêm React island `theme_ntt/ProfileNavigation` để đi nhanh đến các
nhóm đang hiển thị, và dùng `scss/ntt/_profile.scss` để đồng bộ header/thẻ theo token sáng/tối. Renderer
`classes/output/core_user/myprofile/renderer.php` gọi nguyên renderer Moodle và chỉ thêm placeholder
React; không tạo lại thông tin, can thiệp quyền riêng tư, sửa link, di chuyển DOM hay thay handler.
Nếu React không tải, cây hồ sơ Moodle và CSS vẫn hoạt động. Các trang profile/course khác không
nhận island. Nút Reset, Edit profile và Message vẫn là của Moodle.

Nguồn React: `js/esm/src/ProfileNavigation.tsx`; assets production/developer trong `js/esm/build` được
build bằng esbuild 0.25.12, external React/runtime, như `DrawerCurrent`. Moodle Grunt là builder chuẩn.
Sau khi cập nhật theme, chạy `php admin/cli/purge_caches.php` từ gốc `moodle/` (hoặc
`php ../admin/cli/purge_caches.php` từ `moodle/public/`), rồi tải lại cứng trang. Fixture browser
`deploy/tests/test-moodle-profile-react.mjs` kiểm mobile/desktop, sáng/tối, escaped text và fallback;
`deploy/tests/test-moodle-real-profile.mjs` chạy với Moodle Compose CI dùng dữ liệu thử nghiệm.

### Lịch tháng: React DayPicker + lịch Moodle

`CalendarQuickView` thêm lịch tổng quan tùy chọn (React DayPicker 9.11.1) vào trang tháng;
chấm đánh dấu ngày đang có sự kiện Moodle, chọn ngày sẽ cuộn/đặt tiêu điểm tại ô lịch gốc.
Đây là **phần bổ sung**, không thay thế lưới lịch, dữ liệu, chọn khóa học, bộ lọc, tạo/sửa/xóa,
kéo thả hay phân quyền của Moodle. Chuyển tháng qua điều hướng Moodle sẽ cập nhật tổng quan.
Nếu module không tải, hoặc lịch Moodle không khớp cấu trúc ngày Gregorian, chỉ hiện lịch gốc.
Lịch tổng quan hiện dịch tiếng Anh và tiếng Việt; ngôn ngữ khác dùng tiếng Anh.

Mã nguồn nằm tại `js/esm/src/CalendarQuickView.tsx`. Build tái lập: từ `js/esm/` chạy
`npm ci && npm run build:calendar`; React/runtime dùng ESM của Moodle, DayPicker và date-fns được
bundle. Các giấy phép MIT nằm trong `js/esm/licenses/`. Template override
`templates/core_calendar/calendar_month.mustache` cần so sánh với Moodle khi nâng cấp. Xóa cache
sau khi triển khai. Kiểm tra browser fixture `deploy/tests/test-moodle-calendar-react.mjs`; CI Compose
có kiểm tra tích hợp với Moodle thật.

### Nền nội dung trung tính cho quiz, khóa học và trang dùng chung

`_surfaces.scss` loại nền xanh nhạt trang trí của phần đề bài, chi tiết hoạt động,
các phần môn học, bảng QBank/báo cáo quiz, thẻ và thông báo thông tin; thay bằng
nền panel và viền. Bộ điều hướng React hồ sơ cũng dùng nền/viền đồng nhất. Khu vực
được chọn có viền nhấn; trạng thái đáp án đúng/sai, cảnh báo, điểm, focus bàn phím,
kéo thả và màu phân biệt nhóm câu hỏi vẫn giữ tín hiệu riêng. Nội dung nhúng, plugin
ngoài và CSS do quản trị viên tùy biến không thể đảm bảo đã được bao phủ.

Đây không phải chuyển toàn bộ Moodle thành ứng dụng React: các React island tiếp tục
nâng cấp giao diện, còn biểu mẫu/quiz/khóa học và DOM gốc vẫn do Moodle render và
xử lý để giữ logic PHP, accessibility và fallback khi JS lỗi. Style nền/viền cần
SCSS để áp dụng cả trước khi React tải; không tự dựng lại form hoặc API nghiệp vụ.
Kiểm tra cục bộ bằng `deploy/tests/test-moodle-neutral-surfaces.mjs` (fixture trình
duyệt, không phải E2E), `test-moodle-profile-react.mjs` (React) và
`test_moodle_theme_scss.php` (trình biên dịch scssphp của Moodle). CI Compose có
kiểm tra thêm khóa học Moodle thật; chưa thay thế test làm bài quiz thực tế.
