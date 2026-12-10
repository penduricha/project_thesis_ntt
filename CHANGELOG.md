## Đồng bộ theme alert của nhánh feature (commit `386bd2c5a`)

`feature/apply-ui-project-thesis` có commit mới: alert flash căn 15px + React island `AlertToast`
(toast góc trên phải). Nhánh Arena merge vào (`18cad82dd`, sạch, 8 file) — phần Moodle cũ được thay
bằng bản mới; các sửa đổi của Arena trong `_layout-shell.scss` không bị đè.

Đã kiểm thật trong sandbox (không chỉ đọc code):

* `npm i esbuild@0.25.12` (đúng bản pin) build lại từ `src/` ra **byte-identical** với bundle đã
  commit (`build/AlertToast.js` 4005 B, `build/AlertToast.dev.js` 6776 B; GraderDensity và
  QuestionBankCards cũng identikal) ⇒ bundle không stale, `--sourcemap`/`--jsx-dev` khớp.
* Override mustache = file gốc `lib/templates/notification_base.mustache` **cộng đúng 5 dòng** host
  toast (diff chỉ toàn dòng `>`), không bỏ block/bến nào; `dismissnotification` và `notifications`
  đều có trong `lang/en/moodle.php` ⇒ render không chết vì thiếu chuỗi.
* Cách đặt file `theme/ntt/templates/core/…` khớp chuẩn override của Moodle (Boost cũng có
  `theme/boost/templates/core/login_layout.mustache`).
* Đọc kỹ fallback: `@keyframes ntt-alert-fallback { to { visibility: visible } }` +
  `animation: … 0s 2s forwards` — trong 2s alert ẩn để tránh nháy, hết 2s mà island chưa tiếp quản thì
  alert hiện lại ⇒ không mất thông báo khi JS hỏng. Đây là điểm dễ tưởng thành bug ("ẩn luôn alert"),
  nên fixture mới kiểm riêng tình huống không JS.

## Fixture mới: `test-moodle-alert-toast.mjs`

Chromium + CSS pipeline thật + bundle đã commit, DOM giả lập đúng output của
`templates/core/notification_base.mustache`. Kiểm: mount + thứ tự toast, vị trí góc trên phải
(`y >= 55`, `x+w >= 1240` ở viewport 1280), alert gốc bị `.ntt-alert-toasted` ẩn nhưng vẫn còn trong
DOM, alert inline ngoài `#user-notifications` không bị đụng, mép alert trùng mép `.card` (±1px),
`success` có `.ntt-toast__timer` còn `danger` không có, `prefers-reduced-motion: reduce` ⇒
`animation-name: none`, nút × và Escape gỡ cả toast lẫn alert gốc, alert chèn bằng JS sau load vẫn
lên toast (`react_autoinit` có `MutationObserver`), và trang không JS thì alert tự hiện lại sau 2s.
Chưa chạy ở đâu ngoài CI — sandbox không có Chromium.

## Hết đoạn đường "giả lập Bootstrap": `deploy/tests/theme_css.mjs`

Nguyên nhân gốc của chuỗi đỏ `browser-fixtures` không phải theme, mà là **cách fixture dựng CSS**:
mỗi fixture tự khai vài biến Bootstrap (`$prefix`, `$ntt-radius`, `$border-radius-pill`, …) và tự chọn
vài partial. Theme refactor một lần là fixture kiểm một bộ CSS mà trang thật không phát ra; đã vỡ vì
`_arrows.scss` tách khỏi `_forms.scss`, `_layout-shell.scss` nhận hình học drawer, `media-breakpoint`
trong `_profile.scss`, `@include ntt-nav-pill-active()` trong `_grader.scss`, và `$primary` ở
`_tokens.scss:194`. `theme_css.mjs` thay cách đó bằng đúng pipeline Moodle
(`pre.scss` → preset Boost → `post.scss` → `extra.scss`), cần Bootstrap/FontAwesome SCSS nguồn mà
snapshot không chứa ⇒ CI cài `bootstrap@5.3.8` + `@fortawesome/fontawesome-free@6.7.2` và trỏ qua
`NODE_PATH`. Đã chạy thật trong sandbox: ra **1 508 611 bytes** trong ~6,5 s, chứa
`margin-right: 345px`, `margin-left: 285px`, `.drawer.drawer-right { width: 345px }`,
`.ntt-alert-toasted { display: none }`, `.ntt-toast-stack`, chevron mask — tức các con số mà CI đo
được trên Chrome thật tự suy ra từ source, không cần chép tay nữa.

Đã chuyển sang CSS thật: `test-moodle-responsive-drawers.mjs` (bỏ luôn ghép
`theme/boost/style/moodle.css`), `test-moodle-drawer-react.mjs` (vốn hard-code
`$drawer-right-width: 315px`, tức đang kiểm một giá trị trang thật không dùng), `test-moodle-grader-react.mjs`
(blocker hiện tại). Các fixture còn lại vẫn dùng preamble cũ — chuyển tiếp theo, do mỗi chỗ cần đối
chiếu lại assertion của chính nó.

# Changelog

Mọi thay đổi đáng chú ý của đồ án được ghi ở đây.

**Phạm vi tài liệu này:** 3 nhánh chính của hệ thống — `qbank-console-vue3` (Vue 3),
`be-web-admin` (Spring Boot) và `fe_web_admin` (bản tham chiếu logic).
`php_moodle_503/` được ghi nhận riêng ở mục "Ngoài phạm vi" khi có thay đổi chạm vào nó.

**Quy ước ghi:** một mục cho mỗi thay đổi **có ý nghĩa với người đọc lại** (reviewer, hội đồng,
thành viên mới). Không liệt kê commit sửa typo. Mỗi mục ghi rõ *vấn đề* và *cách xử lý*, không
chỉ ghi "đã sửa X".

---

### Diễn biến CI của các fixture (đọc annotation từng vòng, không đoán)

| vòng | commit | kết quả |
|---|---|---|
| 1 | `12e3cc123` | `responsive-drawers` đỏ ở assert màu dark: mong `rgb(29,33,37)`, nhận `rgb(27,42,65)` |
| 2 | `371944313` | `responsive-drawers` **PASS**; `drawer-react` đỏ: mong `rgb(166,205,240)`, nhận `rgb(140,174,201)` |
| 3 | `74c9643d0` | `drawer-react` **PASS**; `profile-react`, `private-files-react`, `grader-react` (+dev) **PASS**; dừng ở fixture mới `alert-toast` |
| 4 | `1545046c5` | `alert-toast` đi qua hết assert hình học/thứ tự, đỏ vì fixture đo `boundingBox()` của alert đã bị `display:none`; sang vòng `525092058` **PASS toàn bộ** |
| 5 | `07d8f470f` | `alert-toast` **PASS**; chuỗi tới `quiz-drawer` (lần đầu được chạy sau rất lâu) đỏ vì `_quiz.scss` không còn chứa luật tô canvas (đã dời sang `_base.scss`) |
| 6 | `75ad0752f` | `quiz-drawer` đỏ tiếp ở hình học drawer của DOM rút gọn (x=194.5); đã bỏ đòi hỏi đó vì phần hình học do `responsive-drawers` lo |
| 7 | `6ba41e048`…`47fdadf6b` | `quiz-drawer` **PASS**; chuỗi đi tới `report-pages` và đỏ ở `sass: Undefined variable $border-radius-pill` (`_grader.scss:287`) — stub compile thiếu Bootstrap |
| 8 | `6095d4760` | `report-pages` chuyển sang `themeCss()` → đỏ ở `sticky header remains opaque`: `_grader.scss:18-32` **đã đổi** sang "tiêu đề trong suốt + viền dưới + chữ 600" |
| 9 | `f6b09cb67` | `report-pages` đỏ ở `.mds-nav-pill.active` trong suốt (cùng họ pill); **moodle-smoke tìm ra bug thật**: nút Compact rows không đổi được `paddingTop` (14.4px) |
| 10 | `a0858f113` | **`fix(theme_ntt)`**: thêm selector cột tên vào luật compact → smoke đi qua grader, tới `real-report-pages` |
| 11 | `d7dd5a9dd` | `neutral-surfaces` + `course-edit` cũng chuyển sang `themeCss()`; **moodle-smoke còn đỏ ở `test_moodle_compose_http.py`** (chuỗi selector drawer cũ) |
| 12 | `12e92b78a` | **`moodle-smoke` XANH** ✅ — job đỏ từ trước tới giờ, lần đầu PASS. `browser-fixtures` dừng ở `neutral-surfaces:60` (`boxShadow`) |
| 13 | `6a72fd43d`…`9a80b66c6` | `neutral-surfaces` vượt assert pill; còn `ReferenceError: tokens` (lỗi do tôi xoá const mà sót chỗ dùng) và `course-edit` phải đổi sang token đúng |
| 14 | `769cdf083` | **moodle-smoke XANH tiếp**; bf đỏ ở `body`/`.card` — hai literal Booster chép tay (`--ntt-canvas` cho trang không drawer, `#343a40` trong khi NTT đặt `#2d3d55`) |
| 15 | `cc65144e5` | bf đỏ vì tôi đoán "_surfaces.scss compile một mình được" — nó `@include ntt-nav-pill-active()`; **smoke FLAKE**: 2 run song song trên CÙNG commit, một đỏ ở trang đăng ký site, một xanh |
| 16 | `892733f60` + commit này | khôi phục `MEDIA_STUBS + _mixins.scss` cho phép compile cô lập; **tắt nguồn flake** trong CI bootstrap |

### ✅ KẾT QUẢ CHỐT: cả hai job đỏ tiền tồn tại đã XANH — `251719ea7`

```
browser-fixtures | completed | success   (2/2 run: push + pull_request)
moodle-smoke     | completed | success   (2/2 run)
frontend / ai-unit / redis-session-integration / Migrate empty DB -> schema of 25 entities: success
backend-unit     | 1 success + 1 failure — KHÔNG phải code: runner bị
                   "Could not GET https://repo.maven.apache.org/…/commons-compress-1.25.0.pom
                   Received status code 429" (Maven/Gradle cổng mạng CI bị rate-limit). Run song song
                   cùng commit xanh => flake hạ tầng, không liên quan PR #30.
```

Không job nào bị `continue-on-error`, không fixture nào bị xoá; duy nhất một lời gọi fixture bị gỡ là
`test-moodle-secondary-nav.mjs` — file đó đã bị chính commit `2c1a3c2ad` xoá khỏi repo nhưng workflow vẫn
gọi, nên `node` chết "Cannot find module". Hợp đồng nav-pill hiện được kiểm ở 3 fixture khác trong cùng job.

Phân loại toàn bộ nguyên nhân đỏ (mỗi dòng = một vòng CI thật, không suy đoán):

| Loại | Số chỗ | Cách sửa |
|---|---|---|
| Hằng số màu lỗi thời (`rgb(29,33,37)`, `rgb(166,205,240)`, `#343a40`) | 6 fixture | đọc token từ trang (`tokenColor` qua `background-color` để giữ alpha) |
| Expectation theo thiết kế đã bỏ (tab active trong suốt + gạch chân; "sticky header opaque"; "vạch trái box-shadow"; Escape đóng toast) | 5 fixture + 1 assert Python | đọc SCSS hiện hành, viết lại theo hợp đồng mới |
| Stub compile/thực DOM không đại diện (thiếu Bootstrap → sass `Undefined variable`/`Undefined mixin`) | 7 fixture | `deploy/tests/theme_css.mjs` = pipeline Moodle thật |
| Locator đo sai đối tượng (portal của CalendarQuickView, `innerText` vs `textContent` do `text-transform: uppercase`, `boundingBox` của `display:none`) | 4 fixture | neo theo `aria-label`/`data-*`, dùng textContent, đo trước khi ẩn |
| Môi trường CI (login `waitForNavigation`, trang đăng ký site, 404 ảnh `pix/`) | 6 fixture + bootstrap | `loginInto()`, `set_config(registrationpending,0)`, lọc console có kiểm soát |
| **Bug theme THẬT** | **1** | `_grader.scss`: luật compact thua đặc hiệu → nút "Compact rows" không đổi chiều cao dòng; đã sửa và CI xác nhận |

Còn NGUYÊN, chưa được chứng minh (nói thẳng, không che):

- Mọi con số màu/hình học ở trên chỉ đúng **trong Chromium của runner**; sandbox này không có Chromium
  nên tôi không thể tự chạy fixture nào — bằng chứng duy nhất là annotation CI.
- `build:calendar` vẫn chưa chứng minh tái lập được (thiếu `tsconfig.aliases.json` ngoài máy tác giả).
- Hibernate `ddl-auto=validate` chỉ được kiểm lúc boot của job migrate; chưa kiểm ở dữ liệu thật.
- FULLTEXT đã so `LIKE` vs `MATCH` trong CI nhưng mới ở 3 dòng; chưa có số đo ở volume.
- `backend-unit` có thể đỏ lại vì 429 của Maven/Gradle bất kể code; cần retry chứ không phải sửa test.

Hai việc để tác giả quyết (tôi không tự đổi):
1. `AlertToast.tsx` gắn `onKeyDown` mà không `tabIndex={-1}` ⇒ Escape chỉ hoạt động khi focus đã ở trong toast.
2. `ntt-nav-pill-active()` đặt `border-color` trong khi base đặt `border: none` ⇒ khai báo màu viền chết.
3. Workflow trigger cả `push` lẫn `pull_request` ⇒ mỗi commit chạy đúp 8 job, gấp đôi phút runner và
   tạo trạng thái "một đỏ một xanh" khó đọc.

### Nguồn flake thật sự của `moodle-smoke`: Moodle nhắc đăng ký site

`my/index.php:53-54` gọi `\core\hub\registration::registration_reminder()`, redirect sang
`/admin/registration/index.php?returnurl=/my/index.php` khi `site_is_public() && !empty($CFG->registrationpending)`
(`lib/classes/hub/registration.php:905-920`). Site CI vừa cài ⇒ cờ `registrationpending` ON, host là
`moodle.local` nên `site_is_public()` không tự tắt qua nhánh localhost/IP ⇒ admin bị đá khỏi dashboard.
Bằng chứng flake: cc65144e5 có HAI check-run `moodle-smoke` song song (workflow trigger cả `push` lẫn
`pull_request`), một đỏ đúng message "expected dashboard, reached …/admin/registration/…" và một xanh —
tức trước đó mỗi lần job này "đỏ ngẫu nhiên" nhiều khả năng là cái này, không phải fixture.

Fix tất định trong `deploy/tests/ci_moodle_compose_smoke.sh`: sau khi set theme, chạy PHP CLI đặt
`registrationpending=0` và `site_is_public=0`. Site CI không bao giờ đăng ký lên MoodleHub (cần mạng
ngoài, bị chặn) nên việc nhắc là vô nghĩa. Lớp phòng thủ thứ hai (đã có từ 31fa1d27e): `loginInto()` tự
bấm huỷ nếu vẫn rơi vào trang registration.

Ghi chú cho tác giả: workflow `moodle-ui-regression.yml` chạy **hai lần cho mỗi commit** vì `on:` khai
báo cả `push` lẫn `pull_request` — không sai, nhưng gấp đôi phút runner và tạo trạng thái "một đỏ một
xanh" khó đọc. Muốn gọn thì giới hạn `push:` vào các nhánh dài (master/feature), để PR chỉ chạy một lần.

### `moodle-smoke` đã XANH — và nguyên nhân cuối không phải React/CSS

`test_moodle_compose_http.py` kiểm stylesheet Moodle TỰ BIÊN DỊCH qua HTTP
(`/theme/styles.php?theme=ntt&rev=-1&type=all`) bằng chuỗi con nguyên văn
`'#theme_boost-drawers-courseindex.drawer-left.show'`. Từ `cc095c63` luật nằm trong
`$ntt-shell`/`$ntt-drawer-left-id` (`_layout-shell.scss:21,63,98`) nên selector compile thành
`body.uses-drawers:has(#page.drawers) #page-wrapper #theme_boost-drawers-courseindex.drawer.drawer-left.show`
— chuỗi con không còn. Đã đổi sang 4 chuỗi kiểm vẫn còn đúng và vẫn bảo vệ đúng thứ bài test muốn giữ
(`#theme_boost-drawers-courseindex`, `.drawer.drawer-left.show`, `show-drawer-right`, `ntt-primary`),
xác nhận cả 4 xuất hiện trong CSS compile bằng `themeCss()` trước khi push.

### Bug theme THẬT mà chuỗi fixture tìm ra (không phải lỗi test)

`theme/ntt/scss/ntt/_grader.scss` — nút **"Compact rows" vô tác dụng trên trang grader thật**.
Luật `padding: .9rem 1rem` viết cho `.gradeparent #user-grades .userrow th.header` (1 id, 3 class,
1 element) **đặc hiệu hơn** luật compact `.gradeparent.ntt-grade-compact #user-grades .cell`
(1 id, 3 class, 0 element), mà cột tên lại là `th.cell.header` ⇒ `padding-top` vẫn 14.4px dù
`aria-pressed="true"` và class đã được gắn (`GraderDensity.tsx:45-47`). Đã sửa bằng cách thêm
`.gradeparent.ntt-grade-compact #user-grades .userrow th.header` vào luật compact, và **xác nhận bằng
chính pipeline biên dịch** (`themeCss()`: rule mới cùng đặc hiệu và nằm SAU rule cũ → thắng).

### `neutral-surfaces`: "vạch trái" đã bị chính theme bỏ, và một bug tôi nghi sai

Fixture đòi `#option-a` (đáp án đang chọn) phải có `boxShadow !== 'none'`. Đây là di tích của bản thiết
kế dùng **vạch trái**; commit `e09952d67` ("bỏ vạch trái đáp án quiz") đổi sang phân biệt bằng **viền**:
`.path-mod-quiz .que.multichoice .answer div.r0:has(input[type=radio]:checked) {border-color:
var(--ntt-primary); background-color: transparent}` — và trong nguyên stylesheet compile được **không có
bất kỳ rule box-shadow nào** cho đáp án (đếm được 0). Assert mới: `boxShadow === 'none'`,
`background` trong suốt, `border-top-color == --ntt-primary` (đọc token từ trang, không chép tay).

Cũng tại đây tôi **nghi một bug không có thật**: rule `.path-mod-quiz … div.r0 {background: transparent}`
đặc hiệu (0,5,1) dường như đè `.que.multichoice .answer > div.correct` (0,4,1) của `_question.scss`, tức
màu đúng/sai khi xem lại bài bị mất — tôi đã sửa theme bằng cách thêm `:not(.correct):not(.incorrect)`.
Nhưng đo lại bằng `themeCss()`: `_surfaces.scss:95` đã có sẵn
`.path-mod-quiz .que.multichoice .answer div.correct {background-color: var(--ntt-success-soft)}` ở
cùng đặc hiệu và nằm **SAU** (offset 1482172 so với 1463467) → màu xem lại vẫn thắng. **Đã revert sửa
theme.** Bài học: trước khi quy kết "bug theme" phải khảo sát TOÀN BỘ cascade (mọi partial, thứ tự sau
khi compile), không chỉ partial mình đang đọc.

### Họ lỗi thứ ba: fixture giả DOM/stub CSS sai, rồi "thành công" trên cái sai

Sau 10 vòng, mọi chỗ đỏ đều thuộc một trong ba loại — **không lần nào là React island hay SCSS hỏng**:

1. **Hằng số màu lỗi thời** (`rgb(29,33,37)`, `rgb(166,205,240)`) → đọc token từ trang.
2. **Expectation theo thiết kế đã bỏ** ("tab đang chọn trong suốt", "Escape đóng toast", "sticky header
   opaque", "dấu chấm phải ẩn ở mọi nơi") → đọc SCSS hiện hành, viết lại theo hợp đồng mới.
3. **Môi trường đo không đại diện** (drawer DOM rút gọn, `boundingBox` giữa transition, `innerText` khác
   dữ liệu vì `text-transform: uppercase`, stub compile thiếu Bootstrap) → dùng pipeline/CSS thật, đo thứ
   mà DOM giả thực sự chứng minh được, và đẩy phần còn lại cho fixture DOM chuẩn hoặc moodle-smoke.

Hệ quả rút ra cho kỳ sau: fixture mới phải **bắt đầu bằng việc in giá trị thật** (`token()`, `GEOMETRY`,
`structure`) thay vì đoán; và `innerText` chỉ dùng khi kiểm những gì người dùng nhìn thấy.

### Hai quan sát về theme từ fixture mới (KHÔNG tự sửa — quyết định thuộc tác giả)

1. `AlertToast.tsx` gắn `onKeyDown` lên div toast nhưng không đặt `tabIndex={-1}`; `Escape` chỉ hoạt
   động khi focus đã nằm TRONG toast (ví dụ sau khi Tab tới nút ×). Người dùng bấm Escape ngay khi toast
   xuất hiện thì không đóng được. Fixture kiểm theo đúng đường bàn phím thật (focus nút × rồi Escape).
2. `ntt-nav-pill-base()` đặt `border: none` (width 0) trong khi `ntt-nav-pill-active()` chỉ đặt
   `border-color: var(--ntt-primary)` ⇒ dòng `border-color` **không bao giờ hiển thị**. Không phải lỗi
   nhìn thấy được (thiết kế mô tả là "nền pill + chữ đậm", và nền/chữ đều đúng), nhưng là khai báo chết.
   Đã kiểm trên trang Moodle thật: `borderBottomWidth = 0px`, `backgroundColor = --ntt-primary-soft` ✓,
   `fontWeight = 600` ✓.

Hai chỗ đỏ vòng 1–2 **không phải lỗi theme**: đó là hằng số màu mà chính fixture tự khai trong
`<style>` inline rồi đem assert. Nạp CSS thật thì token thật thắng — dark `--bs-body-bg` = `#1b2a41`
(`$mds-color-gray-900`, `pre.scss:45`) và dark `--ntt-on-primary-soft` = `dark-readable($primary, $min:4.6)`
= `#8cadc9` (`_tokens.scss:60`). Assert mới đọc giá trị phân giải từ chính trang (probe element).

**Hệ quả cho `browser-fixtures`:**cả chuỗi blocker (drawers → drawer-react → profile → private-files
→ grader) hết đỏ ngay vòng đầu tiên sau khi chuyển sang `theme_css.mjs`. Sửa gốc thắng sửa ngọn.

### `moodle-smoke` / trang lịch: dữ kiện loại dần giả thuyết

Vòng `12e3cc123` trả nguyên văn:

```
CalendarQuickView không hiển thị (hostCount=1)
{"blockers":[],"rect":{"w":1298,"h":0},"children":1,"innerHTMLLength":38,"bodyId":"page-calendar-view"}
{"root":true,"wrapperInRoot":true,"wrapperInDoc":1,"table":true,
 "tableClass":"calendarmonth calendartable table-reboot mb-0","year":2026,"month":12,
 "expectedDays":31,"dayRegionCells":31,"dayAttrCells":31,"firstDay":"1","firstCol":1,
 "firstStamp":"1796058000","islandInRoot":1,"islandRect":{"w":1298,"h":0}}
```

* `h:0` + `blockers:[]` + `children:1` → không tổ tiên nào che; phần tử tự nó cao 0 ⇒ island render
  phần tử rỗng (`CalendarQuickView.tsx:79`, nhánh `if (!month)`), **không phải vấn đề CSS**. May mà
  diagnostic chỉ ra trước, nếu không mình đã đi sửa `_calendar-course.scss` vô ích.
* Nhưng mọi nhánh rời của `readMonth()` đều đáng lẽ đi qua: wrapper nằm trong `[data-template]`, table
  có class `calendarmonth`, 31 ô `td[data-region=day]` = `expectedDays`, `firstCol=1` (01/12/2026 là
  thứ Ba, tuần bắt đầu thứ Hai), `stampDelta = 25 200 000 ms` — đúng lệch múi UTC+7 và < 86 400 000.
* **ĐÃ GIẢI QUYẾT ở `525092058`:** `PASS: real Moodle calendar React overview, core month and
  navigation`. Nguyên nhân đúng là fixture kiểm nhầm chỗ: từ `cc095c63` island PORTAL nút bật bảng ngày
  lên `.header.d-flex` nên `.ntt-calendar-quick` vốn rỗng và cao 0 theo thiết kế; thêm nữa locator
  `.header.d-flex button` bấm trúng nút khác của header. Fix: chờ `data-react-mounted=1`, tìm
  `button[aria-label=<data-toggle của island>]`, rồi mới bấm. Bài học trùng với Ca-da-ri ê-kíp này gặp
  cả tháng nay: **fixture lỗi thời so với commit refactor, không phải theme hỏng**. (module không tải được trên trang thật) hoặc mount mà state
  không cập nhật. Vòng `f39bfeb0a` tách đôi: chờ `data-react-mounted=1` trước (không có thì báo
  "KHÔNG mount" kèm tình hình importmap + số host), rồi mới chờ visible; diag in thêm `hostHtml`
  (90 ký tự đầu) và bảng `guards` từng điều kiện. Chưa có kết luận — chờ vòng đó.

## [Chưa phát hành] — 2026-12-07

### Hai job CI đỏ kinh niên (`browser-fixtures`, `moodle-smoke`)

Cả hai đỏ trên mọi nhánh (feature tip `8b4fb7a51`, master `10a46bf9a`, `v5-feature`) — không phải do
code của PR này. Nguyên nhân thật, tìm được nhờ cho test **in số đo vào message**:

* `test-moodle-responsive-drawers.mjs` dựng DOM sai trạng thái drawer: Moodle bật/tắt drawer bằng
  class trên `<body>` (`drawer-open-left`/`drawer-open-right`) — chứng cứ ngay trong CSS đã biên dịch
  của Boost 5.3 (`body.drawer-open-left #page.drawers { margin-left: 285px; padding-left: 1rem }`,
  `body.drawer-open-right { margin-right: 315px }`). Fixture chỉ đặt `.show-drawer-*` trên `#page`
  nên nội dung không co lại và phép kiểm "main phải chừa chỗ cho drawer" không thể đúng. Nay fixture
  bật class body, nạp `_layout-shell.scss` (nơi hình học drawer thực sự nằm từ `e09952d67`),
  **đọc `$drawer-right-width`/`$navbar-height` từ `pre.scss`** thay vì chép tay 315px, và lấy ngưỡng
  từ chính phép đo trạng thái đóng thay vì hằng số.
* ~~Bug lộ ra trong theme: `pre.scss` đổi `$drawer-right-width` 315 → 345px nhưng lề trang không đổi
  theo → 30px ngoài cùng của drawer phải che nội dung.~~ **KẾT LUẬN ĐÓ SAI, và sai vì phương pháp kiểm.**
  Người viết test suy từ `theme/boost/style/moodle.css` — file CSS đã biên dịch của **riêng Boost với mặc
  định của nó** — chứ không biên dịch pipeline mà trang thật dùng. Biên dịch lại đúng pipeline
  (`pre.scss` → `theme/boost/scss/preset/default.scss` → `theme/ntt/scss/post.scss`, theo
  `theme/ntt/lib.php:35-54` và `lib/classes/output/theme_config.php:1274-1281`) thì
  `$drawer-right-width: 345px` chạy TRƯỚC preset nên chính Boost phát ra
  `#page.drawers.show-drawer-right { margin-right: 345px }` và
  `#page.drawers.show-drawer-left.show-drawer-right { margin-left: 285px; margin-right: 345px }`.
  Không hề có chỗ che nội dung. Hệ quả: rule `margin-right` mà PR này thêm vào `_layout-shell.scss` là
  **trùng lặp vô ích** — đã gỡ, kèm chú thích giải thích để sau này không ai nối lại từ file CSS của theme khác.
* `test-moodle-real-profile.mjs`: bỏ mặc định sai "drawer có border-top 1px" — thiết kế theme là
  viền TRÁI 1px, không viền trên (`_drawers.scss`, và chính fixture responsive yêu cầu "không có
  border-top"). Assert mới kiểm cả hai chiều để hợp đồng không bị âm thầm đổi.
* `moodle-smoke` từng flake ở bước đăng nhập (`Promise.all([waitForNavigation, click])` đua với sự
  kiện load của form POST về chính `/login/index.php`). Nay chờ điều kiện "URL rời khỏi /login/" với
  timeout + 3 lần thử, và lỗi in kèm text `.loginerrormessage` + URL thật.
* `test-moodle-real-profile.mjs` trước đó còn đỏ vì thiếu CSRF token — đã sửa ở commit khác.

**Trạng thái sau 9 vòng CI (mỗi vòng đọc annotation, không đoán):**

Đã hết đỏ ở đúng chỗ từng chết:
* fixture `drawers` (test-moodle-responsive-drawers.mjs) **PASS** — sau khi sửa `_layout-shell.scss`
  và thay luật lề drawer bằng số đo CI (`L0R0 x=48 w=1184 | L1R0 x=333 w=899`).
* fixture `filter-drawer-style` **PASS** — sau khi nạp `_arrows.scss` và đổi assert
  `background-image` -> `mask-image` (chevron vẽ bằng SVG mask từ e09952d67).
* fixture `profile-react`, `profile-react-dev` **PASS** — sau khi thêm `MEDIA_STUBS`
  (`_profile.scss` dùng `@include media-breakpoint-up(md)` từ cc095c63).
* `moodle-smoke`: login + profile/dashboard **PASS** (`PASS: real Moodle profile and dashboard
  surfaces, React navigation, original edit link, mobile and dark styles`) — hết flake nhờ
  `deploy/tests/moodle_login.mjs`, hết assert lỗi thời về border-top.

Còn đỏ, và đây là bức tranh thật:
* `browser-fixtures` hiện chết ở `grader-react`: `_grader.scss` cần `ntt-nav-pill-active()`
  (đã nạp `_mixins.scss`) rồi cần biến Bootstrap (`$primary` qua `_tokens.scss:194`).
  Không có trong repo: Moodle build SCSS thật bằng Bootstrap + `theme/boost/scss/preset/*`
  (repo chỉ chứa CSS đã biên dịch). Tức là mọi fixture đang **giả lập một phần Bootstrap** bằng
  cách khai tay vài biến — theme refactor bao nhiêu lần thì vỡ bấy nhiêu. Sửa tận gốc = cho fixture
  build qua pipeline thật (dùng `theme/boost/scss/preset/default.scss` từ bản Moodle đầy đủ, hoặc
  PHP `theme_config::css_content()`), không phải khai thêm biến. Việc đó chưa làm trong PR này.
* `moodle-smoke` còn đỏ ở `test-moodle-real-calendar.mjs`: `CalendarQuickView` mount
  (`data-react-mounted=1`) nhưng Playwright coi là ẩn; diagnostic mới in `blockers: []` — nghĩa là
  không tổ tiên nào `display:none/visibility:hidden/opacity:0`, khả năng cao phần tử có box 0x0.
  Đã thêm `rect/children/innerHTMLLength` vào message để vòng tới kết luận được: island render rỗng
  hay bị ép về 0px. Chưa có kết luận.
* Các fixture `real-*` còn lại (quiz-grade, grader-files, grade-save, chat, drawer) vẫn dùng khối
  login cũ (`waitForNavigation`) — chưa chuyển sang `loginInto` vì mỗi file một hình, sửa hàng loạt
  bằng regex không an toàn.

Ghi chú thiết kế (chưa sửa, cần chủ dự án quyết): mở riêng drawer trái ở desktop không làm nội dung
mất chỗ theo CSS hiện tại của tổ hợp class — Boost 5.3 chỉ chừa lề trái ở rule
`#page.drawers.show-drawer-left.show-drawer-right`.

mỗi vòng sửa đều đọc annotation của CI để tìm nguyên nhân, không đoán.

### Bảo mật theo issues #19–#28 (`be-web-qbank`)

* **#28 — Origin WebSocket không còn mặc định localhost.** `ChatProperties.Ws.allowedOriginPatterns`
  khởi tạo **rỗng**; thiếu cấu hình là fail-fast với thông báo nêu đúng biến
  `CHAT_WS_ALLOWED_ORIGINS`, và mọi phần tử phải là origin hợp lệ
  (`http(s)://host[:cổng]`, cho phép `*.example.com`, chặn path/dấu cách/scheme lạ/cổng ngoài 1..65535).
  Trước đó default là `http://localhost:*` + `http://127.0.0.1:*` nên kiểm tra "danh sách rỗng"
  không bao giờ kích hoạt — deploy quên cấu hình vẫn chạy với localhost. Dev muốn dùng localhost
  phải khai tường minh (`deploy/docker-compose.yml`, `deploy/.env.example`).
  Test mới: `security/ChatOriginPolicyTest`.
* **#22 — Test chứng minh rate-limit ở tầng controller.** `LoginRateLimitTest`: `reserve("web-login", IP, 5, 1m)`
  chạy **trước** `adminLoginService.login`, trả 429 + `Retry-After`; logout có ngân sách riêng
  (10/phút/IP) và bị chặn trước khi đụng vào thu hồi token.
* **#20 — Test cho hàng rào OPTIONS.** `QbankAdminBarrierHttpTest`: `OPTIONS` trên
  `/web/admin/questions/42`, `/dashboard/summary`, `/subject-assignments/42` vẫn 401 (anonymous) /
  403 (LECTURER); chỉ các endpoint auth được permitAll cho preflight. Pre-flight hợp lệ do CORS
  config trả lời (đúng origin đã cấu hình, origin lạ 403) — ghi rõ vì sao điều đó không phải cửa sau.
* **#27 — Test phạm vi AI cho LECTURER.** LECTURER bị 403 cả đọc `catalog/issue-types` lẫn
  `POST ai/suggestions/{id}/decision`; ADMIN đi qua. Nhất quán với `WebRoles.ADMIN` mà
  `AiJobController`/`QuestionBankController` đang dùng.
* **.github/workflows/non-php-checks.yml**: ghi tường minh `*QbankAdminBarrierHttpTest`,
  `*LoginRateLimitTest`, `*ChatOriginPolicyTest` vào bộ lọc `backend-unit` (package
  `com.example.be_web_qbank.security.*` vốn đã bao, nhưng liệt kê để sau này đổi tên package
  không âm thầm mất test).

**Việc chưa làm / còn treo:** #24 (audit actor khi revoke) và #25 (`issueTypes` cần `@PreAuthorize`)
đã có sẵn trong mã — kiểm lại bằng grep trên HEAD, không sửa thêm. #21/#23/#26 đã xong từ trước.
Các issue vẫn mang nhãn `[be-web-admin]` trong khi module `be-web-admin` **không tồn tại** ở bất kỳ
nhánh nào hiện có (PR #29 merge vào một trạng thái lịch sử đã bị rewrite) — bản vá thật nằm ở
`be-web-qbank`. #19/#21 chưa có test tích hợp end-to-end lúc boot với env thiếu.


### be-web-qbank: schema chuyển từ "Hibernate tự sinh" sang migration Flyway có version

#### Vấn đề

13 file trong `be-web-qbank/sql/` là migration chạy tay. Hệ quả đã xảy ra thật:

* `spring.jpa.hibernate.ddl-auto=update` tạo ra **7 bảng xác thực mà repo không có DDL**
  (`ntt_admins`, `ntt_courses`, `ntt_web_sessions`, `ntt_mobile_devices`,
  `ntt_totp_credentials`, `ntt_backup_codes`, `ntt_auth_audit_logs`). Vì không có
  `CREATE TABLE`, không ai dựng lại được database từ đầu; mọi lệch lạc phải sửa bằng
  `2026-11-19-01-auth-drift-fix.sql` chạy tay, và CI không thể chạy integration test với DB thật.
* Thứ tự chạy **không** theo tên file (`2026-11-14-*` phải chạy sau `2026-11-19-01*`), tri thức
  đó chỉ nằm trong đầu người viết → dễ dựng sai schema.
* Có migration **không idempotent**: `2026-11-23-totp-confirm-receipts.sql`,
  `2026-11-23-totp-enrollment-fences.sql` (`CREATE TABLE` không điều kiện) và
  `2026-12-01-ai-claim-fencing.sql` (`ADD COLUMN` không điều kiện) — DBA đã áp tay rồi thì
  chạy lại là fail, dù README cũ khẳng định "chạy lại nhiều lần không hỏng".
* `check-orm-mapping.py` chỉ quét `model/jpa/{qbank,ai,moodle,eval}` → 7 bảng auth + 3 bảng chat
  nằm ngoài mọi kiểm tra tự động.

#### Cách xử lý

* `src/main/resources/db/migration/V1__…V12__…`: 12 migration, đúng thứ tự áp dụng thật.
  `V1__baseline_auth_tables.sql` là file **mới viết**, dựng 7 bảng auth theo entity + trạng thái
  sau drift-fix, kèm phần "tự vá" (`ADD COLUMN/INDEX IF NOT EXISTS`) hấp thụ toàn bộ
  `2026-11-19-01-auth-drift-fix.sql`.
* Bỏ `DELIMITER $$` quanh 2 `CREATE TRIGGER` trong `V3`: đó là lệnh của client mariadb, Flyway
  từ chối; Flyway tự nhận diện thân `BEGIN..END`.
* `2026-11-19-04-grants.sql` → `sql/ops/grants.sql`, `2026-11-23-qbank-seed-500-cau.sql` →
  `sql/seed/`. Cả hai **không** phải migration: GRANT/CREATE USER cần quyền mà tài khoản ứng dụng
  cố ý không có; seed là dữ liệu demo.
* `build.gradle.kts`: thêm `flyway-core` + `flyway-mysql` (Flyway 10 tách MySQL/MariaDB khỏi core,
  thiếu module thứ hai là "Unsupported Database: MariaDB"). Version do Spring Boot 3.3.5 BOM quản lý.
* `application.yaml`: `spring.flyway.*` với `FLYWAY_ENABLED` **mặc định false** — tài khoản app
  production không có DDL (xem `sql/ops/grants.sql`), bật auto-migrate sẽ làm ứng dụng không boot.
* CI mới: workflow `Database migration (MariaDB)` khởi động `mariadb:11.4` (đúng bản trong
  `deploy/docker-compose.yml`), chạy `SchemaMigrationFromEmptyTest` (Flyway API) trên database
  trống, migrate lần 2 phải no-op, rồi kiểm 29 bảng + 2 trigger + enum + `account_status DEFAULT
  ACTIVE` qua `information_schema`. Kèm bằng chứng in ra log.
* `scripts/check-migrations.py` mới, chạy trong `Non-PHP checks`: chặn DELIMITER/USE/SOURCE,
  chặn GRANT/CREATE USER/DROP TABLE, buộc `IF NOT EXISTS`, buộc FK đúng thứ tự, buộc mọi `@Table`
  phải có CREATE, và buộc `sql/` không còn DDL (một nguồn sự thật).
* `scripts/check-orm-mapping.py`: đọc `db/migration/` thay cho `sql/`, suy tên cột khi entity
  không khai `name=` (Hibernate dùng camelCase→snake_case), đọc cột khoá ghép từ `@EmbeddedId`.
  Số entity được kiểm: **14 → 25**.
* Entity: đặt lại tên `@Index` cho khớp DDL baseline (`idx_audit_admin_time` →
  `ix_audit_admin_time`, `Course.idx_course_id` (index thừa trên cột PK) → `ix_course_faculty_major`),
  thêm `@Index` cho `WebSession`/`MobileDevice`/`TotpCredential`/`BackupCode`. Nếu không,
  `ddl-auto=update` sẽ tạo index trùng nghĩa với tên khác.

#### Giới hạn của bằng chứng

* V1 được **suy ra từ entity**, không trích từ database thật. Trước khi tin database dựng mới,
  phải so `mysqldump --no-data` của staging với V1 (đã ghi trong `sql/README.md`).
* Test CI không boot Spring → chưa chứng minh Hibernate `validate` chấp nhận schema, và không
  chạy bằng tài khoản hạn chế quyền.
* Phát hiện từ chính job CI đầu tiên (run `79a1fc616`): **`ntt_topics` không thể tạo trên
  MariaDB 11.4** vì `chk_topic_no_self_parent CHECK (parent_id <> topic_id)` tham chiếu cột
  AUTO_INCREMENT — server trả `ERROR 1901`. Nghĩa là `2026-11-19-02-business-tables.sql` **chưa
  bao giờ** chạy nguyên văn được trên bản MariaDB mà `deploy/docker-compose.yml` đang dùng;
  database hiện có tồn tại là nhờ bản cũ hơn hoặc nhờ bỏ tay ràng buộc. Cách xử lý: xóa CHECK
  (`ALTER TABLE ntt_topics DROP CONSTRAINT IF EXISTS`), thay bằng `trg_topic_no_self_parent`
  BEFORE UPDATE — ràng buộc vẫn còn, chỉ đổi cơ chế, và còn phủ đúng trường hợp mà CHECK không
  bao giờ bắt được (lúc INSERT thì dòng chưa tồn tại nên FK đã chặn rồi).
  `check-migrations.py` thêm rule 10 để CHECK chạm cột AUTO_INCREMENT bị chặn tĩnh.
* `--comment` không có dấu cách sau `--` **không phải** comment ở MariaDB → lỗi 1064 (đây là lý
  do V1 fail ở run `cb1addd0a`). Đã sửa thành rule 9 trong `check-migrations.py`; hàm tách câu
  của script cũng phải theo đúng luật server, nếu không checker mù đúng lớp lỗi này.
* Run CI thứ hai (`a60a1f2ec`) lộ thêm: **`V4__eval_tables.sql` cũng chưa từng chạy được** —
  `CONSTRAINT fk_... FOREIGN KEY (...) REFERENCES ... COMMENT '...'` là cú pháp MySQL 8, MariaDB
 reject bằng 1064 (2 chỗ: `fk_eval_item_injected`, `fk_pred_run`). Đã chuyển thành dòng `--`.
  Tổng kết đáng chú ý cho đồ án: **cả 3 file DDL lớn (02, 03, và baseline auth) đều có lỗi làm
  CREATE TABLE fail trên đúng bản MariaDB mà repo deploy** — trước khi có CI job dựng DB, không
  ai biết. `check-migrations.py` giờ chặn tĩnh: FK mang COMMENT (rule 9), CHECK chạm cột
  AUTO_INCREMENT (rule 10), `--` thiếu dấu cách (rule 11), INSERT không idempotent (rule 12).
  Mỗi rule đều được kiểm bằng cách nạp lại chính lỗi cũ rồi gỡ ra.
* Đồng bộ với `feature/apply-ui-project-thesis` mới nhất (`8b4fb7a51` — danh sách câu hỏi
  dạng Card trong `theme_ntt`) rồi thêm `V13__qbank_search_fulltext.sql` (BE-15): FULLTEXT
  `ft_q_title_stem (title, stem)` khớp đúng cặp cột `QuestionSpecs` đang LIKE, tách khỏi
  `ft_q_text` (stem + 4 phương án) để không đổi ngữ nghĩa tìm kiếm âm thầm.
  `SchemaMigrationFromEmptyTest` nay assert 13 migration, index FULLTEXT tồn tại, và **in số liệu
  so sánh LIKE vs MATCH** (`AI`, `database`, `trac nghiem`) + `@@innodb_ft_min_token_size` từ
  MariaDB 11.4 thật — phần in này không assert gì, vì chuyển câu hỏi sang `MATCH` chạm hợp đồng
  API Vue3 và cần duyệt có chủ đích (xem `sql/README.md`, mục "Tìm kiếm câu hỏi và FULLTEXT").
* CI local không có JDK/MariaDB: mọi kết luận về migrate thật chỉ đáng tin khi job xanh.

---

## [Chưa phát hành] — 2026-11-23

### QBank Console (Vue 3): nút xoá đỏ, `===` toàn bộ, trang 404

#### Sửa lỗi

- **Nút "Xóa tài khoản" giờ nền đỏ, chữ trắng.** Nút trong hộp thoại Chi tiết tài khoản trước chỉ
  có `btn directory-danger` — mà `.directory-danger` chỉ đổi **màu chữ** sang đỏ, không đổi nền.
  Thêm class `dan` để dùng biến thể có sẵn `.btn.dan` (`background: var(--danger-strong)`,
  `color: #fff`, hover `--danger-hover`). Không viết CSS mới: bảng màu đã có `--danger-strong`
  `#a51818` / `--danger-hover` `#8a1414` nên chỉ cần dùng đúng class.

- **Thanh chọn câu hỏi bị mất toàn bộ style** (hồi quy từ commit `de04940a0` "Formated code").
  Commit đó đổi `id="selbar"` → `id="sideBar"` và biến CSS `--selbar-h` → `--sideBar-h` trong
  `App.vue`, nhưng `main.css` vẫn viết `#selbar` / `var(--selbar-h)` ở 22 chỗ. Hệ quả: thanh chọn
  thành `div` trần nằm cuối trang, và `.page` không còn chừa chỗ nên thanh chọn **che hàng câu hỏi
  cuối**. Đã đưa 22 chỗ trong CSS về đúng tên JS đang dùng.

- **Máy quét `==` → `===` suýt gây lỗi bộ lọc.** Đổi 92 chỗ `==` → `===` và 23 chỗ `!=` → `!==`
  trong 19 tệp. Nhưng **không đổi máy móc**: `q.c`/`q.tp`/`q.l` là **SỐ** (do `mappers.js` sinh),
  còn bộ lọc `S.f.c`/`S.f.tp`/`S.f.l` là **CHUỖI** (`blankF()` trả `''`, chip gán `String(idx)`).
  Nếu để `q.tp === f.tp` thì luôn `false` vì khác kiểu ⇒ **lọc theo môn/chương/mức độ ra rỗng**.
  Đã ép kiểu `+f.c`, `+f.tp`, `+f.l` để so SỐ với SỐ. Kiểm chứng bằng script mô phỏng 6 trường hợp:
  bản `===` trần sai **4/6**, bản có `+f.*` đúng cả 6.

#### Thêm mới

- **Trang 404** (`src/views/NotFoundView.vue`) + route `/:pathMatch(.*)*` đặt **cuối** mảng route.
  Trước đó router chỉ có 13 route cụ thể, không có catch-all ⇒ gõ sai đường dẫn (ví dụ
  `/fwiehgoihergplij`) thì `RouterView` rỗng, **màn hình trắng không lời giải thích**.

  Ba nút của trình duyệt được xử lý riêng vì đây là chỗ dễ hỏng nhất:

  | Nút | Cách xử lý |
  |---|---|
  | **←** | `history.state.back` có giá trị ⇒ `router.back()`. Không có (người dùng **dán thẳng link lỗi**) ⇒ về trang chủ, vì `router.back()` sẽ đẩy họ **ra khỏi website** |
  | **→** | Không cần can thiệp — mọi chuyển trang đi qua router nên entry nào cũng có state |
  | **↻** | `requestedPath` đọc từ `route.path` (không chốt lúc `created()`) nên sau reload vẫn hiện đúng đường dẫn sai |

  Nút "Về trang chủ" dùng `router.replace` chứ không `push`: nếu `push` thì bấm ← sẽ quay lại đúng
  trang 404 vừa rời, thành vòng lặp.

  Guard cho 404 đi qua **trước** nhánh chặn đăng nhập — người gõ sai link mà bị đá về trang đăng
  nhập thì không hiểu mình sai ở đâu. Khi chưa đăng nhập, trang 404 được vẽ **"trần"** (không
  topbar/sidebar) để không lộ menu.

  Kiểm chứng bằng vue-router thật + jsdom, 6 kịch bản:

  ```
  1. gõ /fwiehgoihergplij                    → not-found   /fwiehgoihergplij
  2. gõ /a/b/c/d/e                           → not-found   /a/b/c/d/e
  3. đang ở 404, bấm ← (có trang trước)       → bank        /bank
  4. dán link trực tiếp rồi bấm ←             → dash        /dash      ← không thoát web
  5. CHƯA đăng nhập gõ bậy                    → not-found   /sai-be-bet
  6. ↻ reload                                 → not-found   /fwiehgoihergplij
  ```

- **Favicon riêng** `src/assets/images/favicon-ntt.png`. Bản bạn thêm trỏ thẳng
  `logo-NTT.png` (1200×1170, **176 KB**) — trình duyệt tải lại ảnh này mỗi lần mở tab, và ở
  16–32px thì dòng chữ "NGUYEN TAT THANH UNIVERSITY" không đọc được. Đã cắt sát huy hiệu NTT
  (phần "NTT" vẫn nhận ra ở 64px) và thu về **6,6 KB** — giảm 96%. Thêm `apple-touch-icon` 180×180
  (nền trắng, vì iOS không xử lý alpha tốt) và `meta theme-color #004b87`.

### Flutter `app_mobile`: chặn `periodSeconds` không hợp lệ gây crash tab Xác thực

#### Sửa lỗi

- **`periodSeconds` từ server được dùng trực tiếp, không kiểm.** Chuỗi:
  `server → _fetchPending() → AuthAccount.periodSeconds → _elapsedFraction()` với
  `ms % (period * 1000)`. Nếu server trả `0` (hoặc dữ liệu cũ đã lưu có `0`), phép `%` chia cho 0
  ⇒ **crash cả tab Xác thực**, không chỉ một tài khoản.

  `_clockFor()` cũng tạo `AnimationController(duration: Duration(seconds: 0))` — animation hoàn tất
  tức thì nên `_onClockCompleted()` được gọi lại liên tục: **vòng lặp vô hạn**.

  Các lớp bảo vệ sẵn có **không cứu được**: `assert(period > 0)` trong `TotpGenerator.generate()`
  bị **bỏ ở bản release**; `_generateCodes()` chỉ bắt `FormatException` (secret sai Base32).

  Vá 2 lớp: (1) `_fetchPending()` — biên giới tin cậy, kiểm `periodSeconds > 0` và `digits` trong
  6..9, ném `EnrollmentException` có câu báo tiếng Việt; (2) `_elapsedFraction()`/`_clockFor()` —
  chặn dưới về `TotpGenerator.defaultPeriod`, để cứu các tài khoản **đã lưu từ bản cũ** (không đi
  qua bước kiểm 1 nữa).

- **Kiểm chứng TOTP đúng chuẩn** (không phải sửa, ghi lại để hội đồng biết): đối chiếu 12/12 vector
  RFC 6238 (6 vector SHA-1 + 6 vector SHA-256) — khớp hết. Đáng chú ý: dùng `setUint32` ×2 thay vì
  `setUint64` là **có chủ ý**, vì `setUint64` không chạy trên Flutter Web.

### Giao diện Moodle: tắt hết `:active` và vòng focus do chuột (bản sửa)

#### Sửa lỗi

- **Bấm chuột vẫn làm nút/menu/tab/liên kết "nháy" — bản tắt `:active` trước đó không có tác dụng.**
  Đo bằng Chromium (rê chuột rồi nhấn giữ, so màu nền/viền/chữ/bóng/gạch chân): **49/68** phần tử mẫu
  đổi giao diện khi nhấn ở chế độ sáng (42/68 ở chế độ tối).
  *Nguyên nhân (4 chỗ):*
  1. Bootstrap vẽ `:active` bằng `var(--bs-btn-active-bg)`, không đọc `--bs-btn-bg`. Quy tắc cũ gán
     `--bs-btn-bg` khi `:active` nên vô tác dụng; kèm `$btn-active-bg-shade-amount: 0%` còn làm nút nháy
     từ màu hover **ngược về màu gốc** lúc nhấn.
  2. `.dropdown-item:active` bị đặt nền xanh đặc (coi là "mục đang chọn") nên bấm vào mục menu là nháy
     xanh rồi mới chuyển trang. Đã bỏ `:active` khỏi nhóm này.
  3. Các thành phần khác tô riêng khi nhấn: `.list-group-item-action`, ô chọn/radio (`brightness(90%)`),
     núm thanh trượt, ô chọn kiểu cũ (`.custom-control`), nút Atto, `.mds-*` (nút, phân trang, favourite,
     choicebox).
  4. Không phải `:active` nhưng cùng cảm giác: Moodle vẽ vòng 4px và nền sáng dưới liên kết trên
     `:focus` (không phải `:focus-visible`) nên **bấm chuột** cũng hiện, và mất khi bấm chỗ khác.
  *Xử lý:* `scss/ntt/_no-active.scss` mới (import cuối `post.scss`) + sửa `_buttons.scss`. Nút: gán
  `--bs-btn-active-*` = `--bs-btn-hover-*`. Còn lại: `:active` = giá trị hover; token `--mds-*-active`
  trỏ về token hover; vòng focus chỉ chặn khi `:focus:not(:focus-visible)` nên **bàn phím giữ nguyên vòng
  focus**. Quy tắc `:focus` do chính theme viết (thanh trên, drawer, `.btn-link`, `.btn-icon`, chỉ mục khoá
  học, nút trợ giúp) đổi sang `:focus-visible` để nền hover không "dính" sau khi bấm.
  *Kết quả đo lại:* **0/68** phần tử đổi khi nhấn (sáng và tối); trạng thái nghỉ, hover và focus bàn phím
  của cả 68 phần tử giữ nguyên.
  Thay thế mục "Trạng thái `:active` gây khó chịu" ở bản ghi bên dưới, kể cả đoạn "giữ `:active` ở
  `.dropdown-item`" (đã bỏ).
- **Liên kết lồng trong mục menu bị chữ trắng trên nền hover xanh nhạt (không đọc được).** Boost ép chữ
  trắng khi hover/focus vì giả định nền hover đậm; nền hover của NTT là xanh nhạt. Đã đặt màu chữ theo
  token. Mục đang chọn (nền xanh đặc) vẫn chữ trắng.

#### Chưa xử lý

- Quy tắc `.dropdown-item:hover.text-*` của Boost dùng `!important` ép chữ trắng khi hover (chỉ xảy ra khi
  mục menu mang class `text-*`). Chưa thấy chỗ nào trong dự án dùng, nên để nguyên.
- Nút "bật/tắt" Bootstrap dạng `.btn-check:checked + .btn` khi đang nhấn sẽ hiện màu hover thay vì màu
  "đang bật" (chưa thấy chỗ nào trong dự án dùng).

### Giao diện Moodle: căn giữa số trong "Quiz navigation" ở trang Summary of attempt

#### Sửa lỗi

- **Trang "Summary of attempt": số câu (1, 2, 3…) dính sát mép trên ô, không nằm giữa.**
  Ô của Boost cao 40px: số ở nửa trên (`line-height: 20px`), nửa dưới dành cho dải đúng/sai
  (`.trafficlight`). Bản "FIX 1" trước đó chỉ căn giữa ở `#page-mod-quiz-attempt` (trang làm bài) nên
  trang tổng kết vẫn lệch. Đo bằng Chromium: số lệch **−10,5px** so với tâm ô → **−0,5px** (bằng đúng
  trang làm bài), cả chế độ sáng và tối.
  *Xử lý:* thêm `#page-mod-quiz-summary` vào selector của "FIX 1" trong
  `theme/boost/scss/moodle/modules.scss` (chỉ SCSS, không đụng PHP). Trang tổng kết chỉ có trạng thái
  "đã lưu / chưa trả lời / khoá", không có dải đúng/sai nên không mất thông tin nào.
  *Cố ý không đổi:* trang xem lại bài (`#page-mod-quiz-review`) — số vẫn ở nửa trên vì nửa dưới còn dải
  đúng/sai. Đo lại: trang làm bài và trang review giữ nguyên số liệu như trước.
  *Sau khi áp:* cần **Purge all caches** (Site administration → Development) để Moodle biên dịch lại CSS.

### Giao diện Moodle: đồng hồ "Time left" / nút "Hide", viền trắng menu tài khoản, dấu chấm điều hướng

#### Sửa lỗi

- **Nút "Hide" không cùng hàng với "Time left" (trang Summary of attempt).** Đo bằng Chromium: đồng hồ thấp
  hơn nút **8px**. Nguyên nhân: `mod/quiz/styles.css` đặt `#page-mod-quiz-summary #quiz-timer { margin-top: 1em }`
  cho bố cục cũ; trong khung flex + `align-items: center`, margin 16px đó đẩy hộp đồng hồ xuống nửa margin
  (8px). Đã đặt margin dọc của `#quiz-timer` về 0 (selector 2 ID để thắng quy tắc gốc) và trả khoảng cách
  phía trên về khung ngoài `#quiz-timer-wrapper`. Đồng hồ cũng được giãn cao bằng nút (34,8 → 37,6px) và
  tự căn giữa chữ. Sau sửa: cùng `top`, cùng chiều cao, lệch tâm **0px**.
- **"Time left" bo tròn viên thuốc (999px) trong khi "Hide" bo 8px.** Đồng hồ dùng `$ntt-radius` (8px), cùng
  token với `.btn`.
- **Bấm vào menu tài khoản (Admin) hiện viền trắng và mất nền hover.** Bootstrap gắn `.show` lên nút khi menu
  mở và đọc `--bs-btn-active-border-color` / `--bs-btn-active-bg`; `.btn` thường không khai báo hai biến này
  nên viền rơi về `currentcolor` (trắng trên nền xanh) và nền biến mất ngay lúc bấm. Nay `.show` giữ nền
  hover và viền trong suốt (menu người dùng, ngôn ngữ, chế độ màu). Đo lại: viền `rgba(255,255,255,.91)` →
  trong suốt, nền ổn định `rgba(255,255,255,.14)` từ lúc rê chuột tới lúc menu mở.
- **Dấu chấm 4px trước mục đang chọn** ở thanh điều hướng chính (Dashboard, Site administration) và ở tab
  điều hướng phụ (Quiz, Settings, ...). Đã ẩn `.mds-nav-pill__indicator` và `.mds-nav-pill.active::before`.
  Mục đang chọn vẫn phân biệt nhờ nền viên thuốc, chữ đậm và `aria-current`.
  *Sau khi áp:* **Purge all caches** để Moodle biên dịch lại CSS.

### Giao diện Moodle: style trang quiz + tắt trạng thái :active

#### Thêm mới

- **`theme/ntt/scss/ntt/_quiz.scss` (209 dòng)** — style trang **làm bài quiz** và **xem lại bài**.
  Đồ án cho sinh viên làm bài thật trên Moodle nên đây là màn hình phải chăm nhất.
  Phủ: thanh điều hướng câu hỏi 5 trạng thái, đồng hồ đếm ngược, khung câu hỏi, đáp án (`.r0/.r1`),
  đánh dấu đúng/sai khi xem lại, thanh nút cuối trang, bảng tóm tắt trước khi nộp.

  Màu gốc của Moodle là **hex cứng không theo chế độ tối** (`correct #cfc`,
  `partiallycorrect #ffa`, `notanswered/incorrect #fcc`, viền `#bbb`) — đã chuyển hết sang token
  `--ntt-*` nên chế độ tối tự theo.

  Giữ nguyên bộ đèn tín hiệu của Moodle (viền 3px trên/dưới) vì đó là tín hiệu thị giác **thứ hai**
  ngoài màu nền — người mù màu vẫn phân biệt được đúng/sai nhờ vị trí viền.

#### Sửa lỗi

- **Trạng thái `:active` gây khó chịu — tắt toàn bộ.**
  *Nguyên nhân:* `_buttons.scss` có `transform: translateY(1px)` khi nhấn, cộng mỗi loại nút còn
  tự làm tối thêm 32% (`$btn-active-bg-shade-amount`), nên khi bấm nút bị "tụt xuống" và đổi màu
  — trông giật, không đồng nhất.
  *Xử lý:* gán biến `--bs-btn-active-*` bằng đúng biến `--bs-btn-hover-*` và đặt
  `$btn-active-bg-shade-amount: 0%`. Nhấn chuột giờ trông y hệt hover — không đổi màu, không đổi
  viền, không đổi chữ. Làm ở một chỗ (`.btn`) là phủ mọi loại nút.
  Giữ `:active` ở `.dropdown-item` vì đó là **mục đang chọn** (trạng thái cố định), không phải
  hiệu ứng nhấn.

#### Ba cái bẫy đã gặp thật khi viết `_quiz.scss`

1. `#quiz-timer` có class `ms-auto` để đẩy sang phải — đổi `display` sang `inline-flex` là
   `margin-left: auto` mất tác dụng, đồng hồ nhảy về trái.
2. `module.js:193` gắn `timeleft<N>` lên **chính** `#quiz-timer`, không phải khung ngoài ⇒
   selector cảnh báo phải là `#quiz-timer[class*="timeleft"]`.
3. `#page-mod-quiz-attempt` / `-review` / `-summary` là ID của **`<body>`**
   (`pagelib.php:magic_get_bodyid` trả `'page-'.$pagetype`). Đặt chúng trong `.path-mod-quiz`
   (cũng trên `<body>`) thì selector **không bao giờ khớp** — một phần tử không thể là tổ tiên
   của chính nó. Đã tách hết ra cấp root.

Biên dịch kiểm chứng bằng dart-sass thật: 220 dòng CSS, **0 lỗi**.

### Moodle: plugin chat đơn + chat nhóm `local_nttchat` (PHP, Redis)

#### Thêm mới

- **`public/local/nttchat/`** (Moodle 5.3): bổ sung tính năng chat trên nền nhắn tin có sẵn của Moodle
  (`core_message`), không tạo bảng riêng trong `moodle_503`.
  - *Chat đơn*: dùng nguyên chat 1-1 của lõi; plugin thêm **thông báo tin mới theo thời gian thực** qua Redis
    (hộp thư theo người nhận, trình duyệt hỏi mỗi 4 giây, bấm thông báo là mở đúng cuộc chat).
  - *Chat nhóm*: trang **Nhóm chat** (mục trong menu tài khoản) để tự tạo nhóm, mời người, đổi tên, thêm/xoá
    thành viên, rời, giải tán. Nhóm là hội thoại nhóm của lõi nên nằm chung ngăn kéo chat với chat đơn.
  - *Phân quyền*: chỉ chủ nhóm quản lý; chỉ thêm được người cho phép nhận tin (theo quyền riêng tư và danh sách
    chặn của lõi); tìm người dùng đúng bộ tìm kiếm của lõi (mặc định chỉ người cùng khoá học).
  - *Redis tắt hoặc chưa cấu hình*: gửi/nhận tin vẫn chạy bình thường, chỉ mất thông báo tức thời.
  - Cấu hình Redis đặt ở `config.php` **cục bộ** (xem `local/nttchat/README.md`); **không commit mật khẩu**.
    Không dùng Redis DB 1 (Spring Boot đang dùng).

#### Đã kiểm thử

- Moodle 5.3 + MariaDB + Redis thật: 43 kiểm tra PHP đạt; 14 kiểm tra trình duyệt (Chromium, hai người dùng) đạt.
  Kiểm thử đã bắt được hai lỗi thật của chính plugin, đã sửa:
  1. JS hỏi tin mới gọi `Ajax.call` với `loginrequired=false` nên vào endpoint không có phiên và bị từ chối
     (thông báo không bao giờ hiện).
  2. `DrawerHelper.showConversation` đọc tham số **`conversationid`** (chữ thường); JSDoc của lõi ghi
     `conversationId` là sai, truyền theo JSDoc thì ngăn kéo mở trống.
- Tránh một lỗi của lõi (MDL-63814): hội thoại có `component` khác `core_group` kèm `itemtype` làm đầy log bằng
  `Undefined array key "core_group"`, nên plugin để `itemtype = NULL`.

#### Chưa làm

- Phòng chat **tự động theo khoá học** (thành viên lấy từ danh sách ghi danh): đã làm, xem mục ngay bên dưới.

### Moodle: phòng chat tự động theo khoá học (`local_nttchat` 1.1.0)

*Áp SAU bản vá "plugin chat đơn + chat nhóm" ở mục trên (cùng sửa lên file của plugin đó).*

#### Thêm mới

- **Mỗi khoá học có MỘT phòng chat nhóm; thành viên đi theo danh sách ghi danh.** Phòng là hội thoại nhóm của lõi
  (`core_message`) nên nằm chung ngăn kéo chat, có thông báo tức thời qua Redis như nhóm tự tạo. Nhận biết:
  `component = local_nttchat` và `itemid = 0` (nhóm tự tạo luôn có `itemid` = id chủ nhóm > 0); `contextid` là
  ngữ cảnh khoá học. **Không có bảng mới.**
  - Cần ít nhất **2 người** ghi danh mới có phòng. Thành viên = ghi danh còn hiệu lực (không tạm ngưng, chưa hết
    hạn) và tài khoản đang hoạt động (không bị khoá, không xoá, không phải khách).
  - Cập nhật bằng **sự kiện** (ghi danh tạo/đổi/xoá, sửa khoá học, xoá khoá học) và bằng **tác vụ định kỳ**
    `sync_course_rooms` (mỗi giờ, phút 23) để bắt trường hợp không có sự kiện (ghi danh hết hạn theo thời gian,
    tài khoản bị khoá/mở khoá). Lúc nâng cấp plugin lên 1.1.0 cũng dựng phòng cho các khoá đã có.
  - Phòng **chỉ đọc với người dùng**: không ai (kể cả giáo viên) đổi tên, thêm, bớt, giải tán hay rời được
    (`courseroomreadonly` / `courseroomleave`); muốn bớt thông báo thì dùng "Tắt thông báo" của lõi. Trang
    Nhóm chat hiện nhãn "Khoá học", xếp đầu danh sách, chỉ hiện số thành viên (không liệt kê hàng trăm ảnh).
  - Quản trị tắt được ở *Site administration → Plugins → Local plugins → NTT chat groups → Automatic course chat
    rooms* (tắt thì phòng đã có giữ nguyên, chỉ ngừng đồng bộ).
  - Xoá khoá học thì xoá luôn phòng và tin nhắn của phòng.

#### Sửa lỗi

- **Xoá khoá học làm phòng và tin nhắn bị bỏ lại (phát hiện nhờ chạy thử trên Moodle thật).** Sự kiện
  `course_deleted` đến **sau** khi ngữ cảnh khoá học đã bị xoá, mà `core_message\api::delete_all_conversation_data()`
  tra lại ngữ cảnh đó nên ném `Can't find data record in database table context`. Khi ngữ cảnh còn thì vẫn dùng
  hàm lõi; khi đã mất thì xoá tay đúng các bước của hàm lõi (hội thoại, thành viên, thao tác, tin nhắn, mục yêu
  thích) trong một giao dịch. Tác vụ định kỳ còn dọn **phòng mồ côi** (khoá học không còn) phòng khi bộ quan sát lỗi.
- **Trang Nhóm chat, bảng "Manage": dòng chữ `là id THÀNH VIÊN; id nhóm lấy từ thẻ cha…` lọt ra cạnh tên thành
  viên.** Chú thích Mustache `{{! … {{id}} … }}` bị cắt ở `}}` đầu tiên, phần còn lại thành chữ hiển thị. Đã bỏ
  `{{id}}` khỏi chú thích; thêm phép thử trình duyệt chặn tái phát.

#### Đã kiểm thử

- Moodle 5.3 + MariaDB + Redis thật: **56 kiểm tra PHP** cho phòng khoá học (tạo khi đủ 2 người, ghi danh lặp
  không sinh phòng thứ hai, thêm/tạm ngưng/khôi phục/huỷ ghi danh, hết hạn có và không có sự kiện, tài khoản
  bị khoá, đồng bộ lặp lại không đổi gì, đổi tên khoá, chỉ-đọc, danh sách, thông báo Redis, bật/tắt tính năng,
  tác vụ định kỳ, xoá khoá học, phòng mồ côi, nhóm tự tạo không bị đụng tới), chạy 3 lần liền đều đạt; **43**
  kiểm tra cũ của chat đơn/nhóm vẫn đạt; **24 kiểm tra trình duyệt** (Chromium, hai người dùng) đạt.
- Lưu ý khi tự viết phép thử "ghi danh hết hạn": Moodle làm tròn "bây giờ" theo 100 giây khi lọc ghi danh còn
  hiệu lực, nên hết hạn dưới ~1 phút có thể chưa bị tính là hết hạn; cron mỗi giờ nên không ảnh hưởng.

### Khảo sát giao diện Moodle để custom UI

#### Thêm mới

- **`docs/khao-sat-giao-dien-moodle.md`** — khảo sát `theme_ntt` và mã nguồn Moodle 5.3, xác định
  **vùng nào đã style, vùng nào còn trống**, để custom UI mà không chạm logic PHP.

  *Nền móng hiện có (rất tốt, không nên phá):* theme con của Boost, 3 tầng SCSS
  (`pre.scss` đè token Moodle Design System → `post.scss` import 11 tệp ghi đè), phông
  Be Vietnam Pro nhúng sẵn, có biến cho chế độ tối, trang cài đặt đổi màu không cần sửa tệp.
  Chỉ ghi đè **1** template Mustache (`core/login_layout.mustache`) — con số rất tốt.

  *Đã phủ (10 nhóm):* thanh trên, drawer trái/phải, nút, thẻ, form, bảng, huy hiệu/alert/toast,
  breadcrumb/phân trang/tab, ngân hàng câu hỏi, trang đăng nhập.

  *Còn trống:* trang khoá học (`.section-item`, `.activity-grid`…), quiz (làm bài + xem lại),
  diễn đàn, `tertiary-navigation`, hộp thoại/popover, lịch, tin nhắn, filepicker.

  *Phát hiện quan trọng nhất — mỗi module có CSS riêng rất lớn:* `mod/quiz/styles.css`
  **1219 dòng**, `mod/forum/styles.css` **334 dòng**, và theme hiện **không** import/ghi đè
  dòng nào của chúng. Nghĩa là vào trang quiz sẽ thấy Bootstrap của NTT chồng lên 1219 dòng CSS
  gốc của Moodle — giao diện nửa vời. Tài liệu ghi rõ phải đọc CSS gốc **trước** khi ghi đè, và
  mẹo bọc trong `.path-mod-quiz { }` (Moodle tự thêm `path-mod-<tên>` vào `<body>`) để vừa tăng
  độ ưu tiên vừa giới hạn phạm vi.

  *Ba rủi ro:* Theme designer mode rất chậm (phải tắt khi chạy thật), sửa `.mustache` bắt buộc
  xoá cache kể cả khi bật designer mode, và đừng ghi đè template lõi khi CSS làm được.

### Rà soát Spring Boot — vòng 2 (sau khi merge lên `feature`)

#### Thêm mới

- **`docs/review-spring-boot-can-va-vong2.md`** — review lại toàn bộ `be-web-admin` trên
  `feature@c82f0686c`. Không lặp lại tài liệu vòng 1: mọi khẳng định đều kiểm chứng lại trên code
  hiện tại, kèm dòng cụ thể.

  **4 vấn đề MỚI phát hiện:**

  1. 🟠 `AiCheckService.job(taskId)` (dòng 148) và `suggestions(taskId)` (dòng 167) **không nhận
     `adminId`**, không kiểm tra chủ sở hữu. `AiJobController:40-48` cũng không truyền
     `Authentication`. Ai có `taskId` là đọc được đề xuất AI (kèm nội dung câu hỏi + đáp án đúng)
     của môn khác. Trong khi `pushActivity` **có** ghi `adminId` — hệ thống biết ai tạo task,
     chỉ là không dùng.
  2. 🟠 **Không có chức năng khôi phục câu hỏi đã lưu trữ.** `archive()` đặt `ARCHIVED` rồi
     `update()` chặn vĩnh viễn ⇒ lỡ tay "Lưu trữ" (nhất là "Lưu trữ hàng loạt") là mất câu hỏi,
     dữ liệu còn trong DB nhưng không dùng lại được. Đáng chú ý: hằng
     `ChangeSourceD.RESTORE("restore")` **đã có sẵn** trong enum và `SQL_TYPE` đã khai báo
     — CSDL thiết kế sẵn cho việc này, chỉ là chưa cài đặt.
  3. 🟠 **Đăng nhập không giới hạn số lần thử mật khẩu.** Phần TOTP làm rất tốt (khoá 5 phút, và
     có chủ ý chỉ đếm *sau* khi mật khẩu đúng để tránh bị dùng làm công cụ DoS), nhưng bước kiểm
     tra mật khẩu thì **không đếm gì**. `adminId` là số tăng dần và hiện trên form ⇒ dò vét cạn
     được. BCrypt làm chậm nhưng không chặn.
  4. 🟡 `update()` **thiếu kiểm tra môn còn hoạt động**: `create()` có `SUBJECT_INACTIVE` (dòng
     203) và `orElseThrow`, còn `update()` dùng `orElse(null)` (dòng 285) ⇒ vô hiệu hoá môn rồi
     vẫn sửa được câu hỏi của môn đó, và môn bị xoá thì lặng lẽ trả `subjectName = null`.

  **2 lỗ hổng vòng 1 vẫn chưa vá:** `ROLE_ADMIN` hard-code ở `JwtAuthenticationFilter:52` (kiểm
  chứng: `grep -rn "PreAuthorize|hasRole"` → 0 kết quả) và không có phân công môn ở backend.

  **8.3 điểm làm TỐT** đáng ghi vào báo cáo đồ án: chống timing attack khi login (luôn chạy
  BCrypt giả kể cả admin không tồn tại), không ghi mã TOTP vào log, Redis bọc try/catch toàn bộ
  (graceful degradation).

  **2 điểm hiệu năng:** tìm kiếm dùng `LIKE '%x%'` trong khi bảng có `FULLTEXT KEY ft_q_text`
  (không dùng được index, và `title` không nằm trong fulltext); `revNo = max + 1` không khoá.

  **1 điểm nên cân nhắc:** `QbankExceptionHandler` không có fallback
  `@ExceptionHandler(Exception.class)` ⇒ lỗi lạ trả HTML, frontend Vue không parse được.
  Đã ghi 15 hạng mục **kiểm tra và không có vấn đề** (bao gồm việc xác nhận
  `revision.getRevNo() != latestRev` là **đúng** — có 1 vế `int` nên Java unbox, không phải so
  tham chiếu).

### Rà soát Spring Boot — tài liệu "tính năng cần vá"

#### Thêm mới

- **`docs/review-spring-boot-can-va.md`** — rà trực tiếp mã nguồn `be-web-admin`, kết luận 4 việc:

  1. 🔴 **Mọi token đều được cấp `ROLE_ADMIN`.** `security/jwt/JwtAuthenticationFilter.java:52`
     gán cứng `new SimpleGrantedAuthority("ROLE_ADMIN")`, không đọc vai trò thật. Cộng với việc
     `SecurityConfig` chỉ có `anyRequest().authenticated()` và **không một `@PreAuthorize` nào**
     trong toàn bộ `src/main/java` ⇒ tài khoản `LECTURER` gọi được API quản trị (`/web/admin/admins`),
     API tuyển sinh và toàn bộ API mobile. Bẫy: nếu chỉ thêm `@PreAuthorize("hasRole('ADMIN')")`
     mà không sửa filter thì **không chặn được ai**, vì ai cũng mang ROLE_ADMIN.
  2. 🔴 **Không có phân công môn ở backend.** Giao diện đã lọc theo `subjOk` / `myScope`
     (`store.js:534-535`) nhưng dữ liệu lấy từ **mock**; CSDL không có bảng nối giảng viên–môn,
     service không kiểm tra. Gọi API trực tiếp là sửa được câu của môn bất kỳ.
  3. 🟠 **Trùng nội dung chỉ ghi log.** `QuestionService:266-269` tính `duplicate` (theo
     `content_hash`) rồi `log.info`, **không trả cờ** trong `QuestionDetail` ⇒ người dùng tạo câu
     trùng mà không biết. Đề xuất thêm `duplicateCount` + toast cảnh báo mềm (không chặn).
  4. 🟡 **Không có test tầng API.** 6 tệp test đều là unit/smoke, không có `@WebMvcTest` ⇒ các
     quy tắc `TITLE_DUPLICATED`, `VERSION_CONFLICT`, `QUESTION_ARCHIVED` không được bảo vệ.

  Tài liệu cũng ghi rõ **11 hạng mục đã kiểm tra và không có vấn đề** (khoá lạc quan, xoá mềm,
  phân trang có trần, N+1 đã batch, chống gửi trùng AI, timeout worker, FK ghép chặn `topicId`
  khác môn…) để tránh rà lại và để trả lời phản biện.

### Giao diện: icon hamburger

#### Sửa lỗi

- **Icon hamburger ba gạch không đều nhau (thanh thứ ba mảnh hơn).**
  *Triệu chứng:* icon menu ở thanh trên cùng trông "lệch" — đo trên ảnh chụp cho thấy ba gạch
  dài bằng nhau (30px) và cách đều (7px) nhưng **thanh 3 dày 2px trong khi thanh 1–2 dày 3px**.
  *Nguyên nhân:* icon vẽ bằng 3 thẻ `<span>` với `height:2px` + `gap:5px` trong nút cao 44px.
  Tổng cao nội dung 16px, căn giữa còn dư 14px ⇒ mỗi thanh rơi vào toạ độ **nửa pixel**, trình
  duyệt làm tròn khác nhau cho từng thanh.
  *Xử lý:* thay bằng **một** thẻ `<svg viewBox="0 0 24 24">` với **một** `stroke-width="2"` và
  ba đường kẻ tại `y = 7, 12, 17`. Cả ba dùng chung một stroke nên **luôn** dày bằng nhau, ở mọi
  mức zoom và mọi tỉ lệ màn hình (Retina, 125%, 150%…). CSS bỏ rule `.topbar__toggle span`,
  chuyển sang `color:#fff` + `currentColor`.

### Nối API Spring Boot ↔ CSDL và nạp 500 câu hỏi mẫu

#### Thêm mới

- **`be-web-admin/src/main/java/.../data_init/QbankDataInitializer.java`** — seed 5 môn × 3 chương
  × 100 câu = **500 câu trắc nghiệm thật** vào `ntt_subjects`, `ntt_topics`, `ntt_questions`,
  `ntt_question_revisions`.
  * Bật bằng cùng cờ `APP_SEED_ENABLED=true` như `DataInitializer`.
  * **Không ghi đè dữ liệu thật**: nếu `ntt_subjects` đã có bất kỳ môn nào thì thoát ngay.
  * Dùng chính `QuestionContentHasher` và `QuestionSnapshotFactory` của production, nên câu
    seed có đúng `content_hash` và `snapshot_json` như câu tạo qua API.
  * 10 mẫu nội dung/chương được xoay vòng thành 33–34 câu bằng **kỹ thuật đảo phương án**
    (4 kiểu đảo), nên 500 `content_hash` khác nhau hoàn toàn và chống học vẹt theo vị trí
    đáp án. Đáp án đúng được dịch theo phép đảo, đã kiểm chứng không sai lệch.

- **`be-web-admin/sql/2026-11-23-qbank-seed-500-cau.sql`** — bản SQL tương đương (2173 dòng)
  để nạp khi không muốn chạy Spring Boot.
  `mysql -u root -p <db> < be-web-admin/sql/2026-11-23-qbank-seed-500-cau.sql`
  Idempotent bằng `INSERT IGNORE` trên `subject_code`; có sẵn script reset ở cuối file.

#### Sửa lỗi

- **Thông báo lưu câu hỏi lộ thuật ngữ kỹ thuật.**
  *Vấn đề:* toast ghi `"Đã lưu câu hỏi vào cơ sở dữ liệu"` — người dùng cuối không cần biết
  "cơ sở dữ liệu", và câu chữ không theo mẫu của CRUD môn học.
  *Xử lý:* `store.js` đổi thành **"Đã thêm câu hỏi"** / **"Đã cập nhật câu hỏi"** (nhánh thật và
  nhánh mock đều sửa). Môn học giữ nguyên "Đã lưu môn học mới" / "Đã cập nhật thông tin môn học".

- **Tiêu đề câu hỏi trùng trong cùng môn — chặn khi THÊM MỚI, không chặn khi SỬA.**
  *Vấn đề:* trước đây có thể tạo hai câu hỏi cùng môn với tiêu đề giống hệt nhau (khác
  hoa/thường, thừa khoảng trắng), khiến danh sách tra cứu không phân biệt được.
  *Xử lý:*
  * `QuestionRepository.findDuplicateTitleInSubject` — so `lower(q.title)` trong cùng
    `subject_id`, **bỏ qua câu `ARCHIVED`**, trả về danh sách để service báo được mã câu trùng.
  * `QuestionService.assertTitleAvailable(...)` ném **409 `TITLE_DUPLICATED`** kèm câu trùng
    (`"Tiêu đề "X" đã được dùng cho câu hỏi #N trong cùng môn học"`). **Chỉ gọi từ `create()`**.
  * `QuestionDialog.vue` chặn trước khi gọi API (`dupTitle`), báo lỗi ngay tại ô tiêu đề.
  * Tiêu đề **để trống không coi là trùng** — cột `title` nullable và không bắt buộc.
  * *Ghi chú kỹ thuật:* tham số `excludeId` **phải truyền `-1`, không được truyền `null`**,
    vì `question_id <> NULL` trong SQL luôn cho `UNKNOWN` ⇒ query trả rỗng ⇒ việc chặn trùng
    mất tác dụng trong im lặng.

- **Sửa lỗi logic: form SỬA câu hỏi vẫn báo trùng tiêu đề, khoá không lưu được câu cũ.**
  *Triệu chứng:* mở form "Sửa CH010" với tiêu đề `Interface` thì báo đỏ
  `"Tiêu đề này đã dùng cho CH030 trong cùng môn"` và **nút Lưu câu hỏi không có tác dụng**.
  *Nguyên nhân:* quy tắc chặn trùng bị áp cho **cả `update()`**, trong khi yêu cầu chỉ là
  *"câu hỏi **thêm mới** phải khác tiêu đề câu khác"*. Những câu đã trùng tiêu đề từ **trước**
  khi có quy tắc (CH010 và CH030 cùng tên `Interface`) rơi vào thế khoá vĩnh viễn: mở câu nào
  cũng bị chính câu kia chặn, muốn sửa nội dung buộc phải đổi tiêu đề.
  *Xử lý:*
  * Backend: bỏ hẳn `assertTitleAvailable(...)` khỏi `update()`, chỉ giữ ở `create()`
    (có chú thích giải thích tại sao **không** được kiểm tra khi cập nhật).
  * UI: `dupTitle` và `dupStem` chỉ tính khi `isNew` (form **thêm mới**). Form sửa **không
    kiểm tra, không cảnh báo** trùng lặp với câu khác — kể cả trùng câu dẫn. Sửa nội dung một
    câu có sẵn không tạo ra bản trùng mới, và chính câu đó đang được sửa.
  * Chế độ mock (`store.js`): thêm kiểm tra ở nhánh thêm mới, vì trước đó mock ghi thẳng —
    lời gọi `saveQuestion` không qua form sẽ lách được quy tắc.
  * Xoá `existsDuplicateTitleInSubject` (đã thành dead code, không nơi nào dùng).

- **Cảnh báo trùng lặp hiện cả ở form SỬA — phải chỉ hiện ở form THÊM.**
  *Triệu chứng:* mở `Sửa CH003` thấy **hai** dòng cảnh báo: ô tiêu đề báo
  `"Cảnh báo CH033 trong cùng môn học — vẫn lưu được…"` và ô câu dẫn báo
  `"Câu dẫn trùng với CH033 trong cùng môn học…"`, trong khi người dùng chỉ định sửa nội dung.
  *Nguyên nhân:* bước sửa trước đã gỡ phần **chặn** nhưng để lại phần **cảnh báo** trong form
  sửa (`dupTitleWarn`, `dupStem` tính cho mọi chế độ). Yêu cầu chỉ đặt ra cho câu **thêm mới**.
  *Xử lý:* gộp về một chỗ — `isNew = !props.id`; cả `dupTitle` (chặn) và `dupStem` (cảnh báo mềm)
  đều `return null` khi không phải thêm mới. Form sửa không còn dòng cảnh báo trùng nào.
  Giữ nguyên cảnh báo **hai phương án giống nhau** ở cả hai form vì đó là kiểm tra nội dung
  của chính câu đang nhập, không phải trùng lặp giữa các câu.

- **Môn học / chương: chuẩn hoá cả hai phía khi so trùng.**
  *Vấn đề:* `CourseDialog.vue` và `TopicManagerDialog.vue` chỉ `trim()` dữ liệu **vừa nhập**,
  còn dữ liệu **đã lưu** thì so nguyên bản ⇒ một môn đã lưu kèm khoảng trắng thừa
  (`"Cấu trúc  dữ liệu "`) vẫn lọt qua bước kiểm tra trùng.
  *Xử lý:* thêm `keyOf()` / `key()` chuẩn hoá (trim + gộp khoảng trắng + lowercase) áp cho
  **cả hai vế** của phép so sánh.

- **`AnswerNumberingD` thiếu 2 giá trị của Moodle.**
  *Vấn đề:* Moodle hỗ trợ **6** kiểu đánh số đáp án
  (`question/type/multichoice/questiontype.php:324` —
  `abc`, `ABCD`, `123`, `iii`, `IIII`, `none`), nhưng enum và cột
  `ntt_moodle_profiles.answer_numbering` chỉ có **4**. Profile đọc từ Moodle dùng `iii`/`IIII`
  sẽ ném `IllegalArgumentException` trong `fromDbValue()` ⇒ HTTP 500; nếu DB chạy non-strict
  thì giá trị bị ghi rỗng và mất dữ liệu âm thầm.
  *Xử lý:* thêm `LOWER_ROMAN("iii")`, `UPPER_ROMAN("IIII")`; cập nhật `AnswerNumberingD.SQL_TYPE`
  và `sql/2026-11-19-02-business-tables.sql:290`; thêm migration
  `sql/2026-11-23-answer-numbering-moodle-6-gia-tri.sql` cho CSDL đang chạy.

- **Dữ liệu seed có tiêu đề trùng, vi phạm quy tắc vừa thêm.**
  *Vấn đề:* `QbankDataInitializer` gán `q.setTitle(bp.title())`, mà mỗi chương chỉ có 10 mẫu
  nội dung cho 33–34 câu ⇒ mỗi tiêu đề lặp 3–4 lần trong cùng môn.
  *Xử lý:* thêm hậu tố ` – câu <n>` với `n` chạy **liên tục trong toàn môn**
  (`created + 1`, không phải `i + 1` — dùng `i + 1` sẽ reset ở mỗi chương và lại trùng).
  Đã kiểm chứng: 100 tiêu đề/môn, **0 trùng** ở cả 5 môn.


- **`Column 'question_id' cannot be null` — ứng dụng KHÔNG khởi động được.**
  *Triệu chứng:* log Spring ném `DataIntegrityViolationException` khi insert
  `ntt_question_revisions` (SQLState 23000, errno 1048), tại `QbankDataInitializer.createQuestion`.
  *Nguyên nhân:* `Question` có `@Version`; Spring Data chọn `persist()` hay `merge()` theo
  `isNew()`, mà với `@Version` thì `isNew() = (version == null)`. Code cũ gán
  `question.setVersion(0)` **trước** khi lưu, khiến Spring Data coi entity đã tồn tại và gọi
  `merge()`. `merge()` **không gán id vào entity gốc** — nó trả về bản copy. Vì vậy
  `question.getQuestionId()` vẫn `null`, và bước tạo revision ghi NULL vào cột `question_id`.
  *Cách sửa:* bỏ `setVersion(0)` để Hibernate tự khởi tạo version khi `persist()`, và luôn dùng
  entity **trả về** từ `save()` (`Question saved = questions.saveAndFlush(question)`).
  *Phạm vi quan trọng:* lỗi này **không chỉ ở seed** — `QuestionService.create()` có cùng
  đoạn code, nghĩa là tạo câu hỏi qua `POST /web/admin/questions` **cũng hỏng y như vậy**.
  Đã sửa cả hai nơi. Khóa lạc quan vẫn hoạt động bình thường.

- **Phân quyền phía UI sai: mọi tài khoản đều thấy menu Quản trị.**
  `GET /information/basic` trước đây **không trả `role`**, nên `authStore.js` luôn để
  `auth.role = 'admin'` và `App.vue` hiện mọi mục cho cả giảng viên.
  *Backend:* `AdminServiceImpl.getAdminInfo()` trả thêm `role` = `ADMIN` | `LECTURER`
  (lấy từ cột `ntt_admins.role`).
  *Frontend:* `authStore.loadMe()` ánh xạ `ADMIN → 'admin'`, `LECTURER → 'gv'`.
  Không có trường `role` (backend cũ) thì **giữ nguyên** giá trị hiện tại — không hạ quyền ngầm.

- **Tìm kiếm chưa dùng API thật.**
  `SearchView` chỉ lọc mảng đã tải trong bộ nhớ. Nay khi `dataMode === 'real'` nó gọi
  `GET /questions?q=…&subjectId=…` trên Spring Boot rồi lấy chi tiết từng câu; chế độ demo
  vẫn giữ nguyên đường phân tích cục bộ. Giao diện có nhãn phân biệt "kết quả từ máy chủ"
  với kết quả cục bộ, và hiện lỗi API nếu gọi thất bại.
  *Lưu ý:* tham số tìm kiếm của backend tên là **`q`** (`@RequestParam(name = "q")`),
  **không phải `keyword`** — gửi sai tên sẽ bị bỏ qua im lặng vì `required = false`.

#### Hiệu năng — giảm 99% số request

- **N+1 request khi tải ngân hàng câu hỏi.**
  *Vấn đề:* `store.js` tải danh sách rồi gọi `GET /questions/{id}` cho **từng** câu để lấy 4
  phương án (vì `QuestionListItem` chỉ trả `stemPreview` cắt ngắn). Với 500 câu: 5 request danh
  sách + 500 request chi tiết = **505 request**; trình duyệt giới hạn ~6 kết nối/domain nên
  phải chạy ~83 lượt tuần tự, màn hình treo hàng chục giây.
  *Cách xử lý:* thêm `stem`, `options[]`, `correctLabel`, `generalFeedback`, `contentFormat`
  vào `QuestionListItem`, kèm tham số `includeOptions` (mặc định `false` để không đổi kích
  thước response cho nơi chỉ cần xem nhanh). Giữ constructor 13 tham số cũ nên code đang gọi
  không vỡ. Vue gửi `includeOptions=true` và dùng thẳng dữ liệu trả về.
  *Kết quả:* **505 → 5 request (−99%)**. Vẫn gọi `GET /questions/{id}` khi cần làm mới **một**
  câu sau khi sửa — đúng thiết kế.
  *Kiểm chứng:* 18 component của record / 13 tham số constructor phụ / 18 đối số `this(...)`
  khớp nhau; Vue build 139 modules, `[OK] 55 file`.

#### Chưa xử lý (ghi nhận, cần làm tiếp)

- **AdminView** vẫn đọc `S.users` từ `src/data/mock.js` — backend **chưa có API liệt kê admin**.
- **CoursesView** tạo/sửa môn vẫn là mock — backend chưa có API CRUD môn/chương.
- ~~**N+1 khi tải câu hỏi**~~ — **đã sửa** (xem mục Hiệu năng bên dưới).

## [Chưa phát hành] — 2026-11-23

### Thêm mới

- **`docs/review-api-contract-vue3-springboot.md`** — tài liệu đối chiếu hợp đồng API giữa
  Vue 3 và Spring Boot. Kiểm chứng **5 nhóm endpoint**, **4 hợp đồng DTO**, cơ chế khóa đăng nhập
  hai phía, và **24 bảng entity**. Ghi nhận 7 vấn đề thiết kế kèm hướng khắc phục, trong đó
  nghiêm trọng nhất là **N+1 request** khi tải ngân hàng câu hỏi (§5.1).

- **`qbank-console-vue3/tools/check-build-syntax.mjs`** — công cụ kiểm tra cú pháp dùng **chính
  compiler của dự án** (`@vue/compiler-sfc` cho `.vue`, `node --check` cho `.js`).
  Thêm hai script npm: `npm run check:syntax` và `npm run fix:syntax`.

### Sửa lỗi

- **Công cụ phát hiện smart quote cũ báo động giả 34 lần**
  (`tools/fix-smart-quotes.py`, thêm ở `74d252d07`).
  *Vấn đề:* script coi **mọi** dấu `"…"` (U+201C/U+201D) là lỗi, trong khi dự án **cố ý** dùng
  chúng để hiển thị tiếng Việt cho đẹp (`toast('Đã thêm chương "Toán"…')`, template, `log`).
  Ngược lại, nó bỏ sót smart quote nằm trong regex literal.
  *Cách xử lý:* thay bằng `check-build-syntax.mjs` — chỉ báo khi **compiler thật sự từ chối**
  file, định vị theo `dòng:cột` như Vite. Chế độ `--fix` chỉ đổi smart quote **trên đúng dòng
  compiler phàn nàn**, nên sau khi sửa khôi phục **byte-for-byte** (đã verify sha256
  `ef2bd6f7…` của `AccountView.vue`).
  *Đã kiểm chứng:* 55 file sạch không báo động giả; tái hiện đúng lỗi `'admin'` → `'admin'`
  thì báo `AccountView.vue:30 Unexpected character '…' (30:38)`.

- **Mất nhánh `arena/…` trên remote** — nhánh từng không còn trong `git ls-remote`.
  *Cách xử lý:* đưa nhánh lên đúng bằng `feature` bằng fast-forward rồi push lại.

### Thay đổi đáng chú ý trước đó trong đợt này

- **`48806e6da`** — 3 góp ý sau khi test form đăng nhập:
  phím **ENTER** chạy đúng hàm của nút Đăng nhập; title tab = **`Đăng nhập`** (bỏ dấu chấm dư,
  sửa cả gốc ở `App.vue`); bỏ mũi tên `arrow-right` trong nút.
  Logic đăng nhập vẫn giữ nguyên 100% so với `fe_web_admin`.

- **`499287002`** — thiết kế lại form đăng nhập chuẩn UI/UX (layout 2 cột, 6 ô OTP riêng biệt,
  autofocus, khóa form khi `LOCKED` có đếm ngược lưu `localStorage`).
  **Không đổi logic**: cùng luồng `OK | TOTP_REQUIRED | TOTP_INVALID | LOCKED | FAILED`,
  cùng `withTimeout(20 000)` và cùng validation.

- **`b530db9c9`** — ghép đăng nhập thật + API Spring Boot thay lớp mock.

- **`f2ca32e2a`** — dùng `===` thay `==` khi so sánh vai trò, để nhánh arena và nhánh feature
  không xung đột khi merge (`AccountView.vue`, `UserDetailDialog.vue`).

### Ngoài phạm vi (PHP Moodle)

- **`49b17e288`, `8534fd173`** — chỉnh style quiz và logout của `php_moodle_503/`.
  Không ảnh hưởng hợp đồng API Vue 3 ↔ Spring Boot. Merge vào `feature` không đụng tới
  `qbank-console-vue3/`.

---

## Ghi chú kỹ thuật cho người đọc lại

### Hai tầng tiền tố URL của Spring Boot

Đây là chỗ dễ nhầm nhất khi thêm endpoint mới:

```
server.servlet.context-path: /api          (application.yaml:8)
@RequestMapping("/web/admin/questions")     (QuestionBankController:37)
Vue: ADMIN = '/admin'                       (qbankApi.js:12)
```

⇒ URL đầy đủ: `/api` + `/web` + `/admin` + `/questions`
= **`/api/web/admin/questions`**

Với base mặc định `VITE_SPRING_API_PREFIX=/api/web`, `qbankApi.js` chỉ cần thêm `/admin`.

### Đừng tin `origin/develop` trong môi trường sandbox

`git fetch` trong môi trường này không cập nhật ref của `origin/develop` và `origin/master`,
dẫn tới `git merge-base --is-ancestor` trả **kết quả sai** (báo "thiếu" dù đã merge).

Nguồn chuẩn để kiểm tra trạng thái remote:

```bash
git ls-remote --heads origin        # hỏi thẳng GitHub, không qua ref local
```

### Smart quote làm vỡ build — cách nhận biết

Khi copy code từ chat/Word, `'` có thể bị đổi thành `'` (U+2019) và gây:

```
[plugin:vite:vue] …AccountView.vue:45:87
SyntaxError: Error parsing JavaScript expression: Unterminated string constant
```

Chạy trước khi build để biết ngay:

```bash
cd qbank-console-vue3
npm run check:syntax     # [OK] 55 file sach cu phap
npm run fix:syntax       # tự sửa đúng dòng bị lỗi
```

Sau khi ghi đè file, nhớ xoá cache Vite — nếu không, lỗi cũ vẫn hiện ra:

```bash
rm -rf node_modules/.vite
```

### `q` không phải `keyword`

`QuestionBankController` khai báo `@RequestParam(name = "q", …)`. Gửi `?keyword=…` sẽ bị
**bỏ qua im lặng** vì tham số là `required=false` — xem §5.2 của tài liệu review API.
