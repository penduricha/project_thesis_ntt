# Theme NTT (`theme_ntt`)

Giao diện Moodle 5.3: xanh thương hiệu `#004b87`, chữ Be Vietnam Pro, bo góc 8px (thẻ 12px),
khung trong suốt và viền phân tách cho hồ sơ, quiz và khóa học, thanh trên cùng xanh đặc.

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
| `scss/ntt/_navbar.scss` | Thanh trên cùng xanh đặc, menu thả xuống. Chế độ tối: huy hiệu số tin nhắn / thông báo chưa đọc giữ đỏ đậm của chế độ sáng (`--ntt-danger` ở chế độ tối là màu chữ đã nâng sáng, làm nền cho chữ trắng chỉ đạt 2,15:1). |
| `scss/ntt/_drawers.scss` | Thanh bên trái (chỉ mục khoá học) và phải (block). |
| `scss/ntt/_layout-shell.scss` | Khung trang: MỘT bố cục drawer cho mọi trang (phẳng, cao 100%, không bo góc, dính mép), tiêu đề thẳng hàng nội dung. Trả bố cục "thẻ nổi" `limitedwidth` của Moodle 5.3 về bố cục cổ điển; không đổi HTML/JS/PHP. |
| `scss/ntt/_buttons.scss`, `_cards.scss`, `_forms.scss`, `_tables.scss`, `_feedback.scss`, `_page.scss` | Thành phần dùng chung. |
| `scss/ntt/_mixins.scss` (`ntt-nav-pill-base/active`) + `_page.scss` | MỘT kiểu pill cho mọi thanh nav phụ (kể cả Report builder và trang tablist như admin/search.php, nơi core chỉ bật `.active`). Không được viết CSS nav riêng cho từng trang; đổi màu pill ở đúng mixin `ntt-nav-pill-active`. Vùng bấm của pill cao tối thiểu 28px (40px ở dưới 768px và thiết bị cảm ứng), WCAG 2.2 SC 2.5.8 cần ≥ 24px. |
| `scss/ntt/_question.scss` | Ngân hàng câu hỏi: bảng danh sách, xem trước câu trắc nghiệm (đáp án đúng/sai). |
| `scss/ntt/_quiz.scss` | Trang làm bài quiz + xem lại: thanh điều hướng câu hỏi (5 trạng thái), đồng hồ đếm ngược, đáp án, đánh dấu đúng/sai, thanh nút cuối trang. |
| `scss/ntt/_surfaces.scss` | Khung trong suốt và border có phạm vi cho quiz, preview câu hỏi và khóa học; giữ trạng thái nghiệp vụ, focus và kéo thả. |
| `scss/ntt/_arrows.scss` + `$THEME->larrow/rarrow/uarrow/darrow` trong `config.php` | MỘT bộ mũi tên chevron cho toàn site, thay mọi tam giác ▲ ▼ ◄ ► của lõi Moodle (ô chọn có tìm kiếm, điều hướng lịch, trang sao lưu, điều hướng chương; nút "◄ Add"/liên kết forum nhờ ký tự ‹ › trong `config.php`). Dùng mixin `ntt-chevron($dir, $size)` (SVG mask, theo `currentColor`, đúng cả chế độ tối). HTML/JS/PHP lõi giữ nguyên, ký tự gốc vẫn còn trong DOM làm dự phòng. Muốn thêm nơi mới: `@include ntt-chevron(down)` vào `::after`. |
| `scss/ntt/_grader.scss` + `js/esm/src/GraderDensity.tsx` | Báo cáo Grader: thanh công cụ (tiêu đề, ô tìm kiếm, "Filter by name") là MỘT khung viền mảnh, cùng chiều cao 2.5rem, tự xuống dòng khi hẹp. React island `GraderDensity` dùng portal đưa số học viên + nút "Compact rows" vào cuối thanh công cụ; không có React thì cụm này nằm ở vị trí cũ, mọi thứ vẫn dùng được. Build: `npm run build:grader-density` trong `js/esm`. |
| `scss/ntt/_grader.scss` (khung cuộn) + `GraderDensity.tsx` | Bảng điểm rộng không còn làm cả trang cuộn ngang: từ 992px và cao từ 560px, `.gradeparent` là vùng cuộn riêng (tiêu đề, cột tên, hàng trung bình của Moodle dính theo khung); island đo vị trí khung (`--ntt-gr-top`), không có JS vẫn dùng được. Điện thoại giữ cách cuộn của Moodle nhưng thu cột tên còn 11.5rem. Sửa kèm: tên hoạt động ở tiêu đề tối đa 2 dòng, menu "…" không còn IN HOA, nút "Compact rows" có tác dụng. |
| `scss/ntt/_question.scss` (mục "Danh sách câu hỏi dạng Card") + `js/esm/src/QuestionBankCards.tsx` + `templates/qbank_viewquestiontext/question_text_format.mustache` | Trang Ngân hàng câu hỏi (`/question/edit.php`): bảng 14 cột bị JS resize cột của Moodle kéo rộng ~1850px làm tràn trang. Giữ NGUYÊN `<table>` của Moodle (chọn nhiều, đổi Status, menu Edit, sắp xếp, lọc, phân trang) và CSS biến mỗi `<tr>` thành Card: hàng 1 chọn/loại/tên/Status/Edit; hàng 2 chip có nhãn (Version, Created by, Last used, Usage, Comments); hàng 3 "Chi tiết" (Needs checking, Facility index, Discriminative efficiency, Modified by, cột lạ do plugin thêm) bấm nút hoặc bấm nền Card để mở. React island `QuestionBankCards` (gắn vào template override của ô chọn "Show question text") thêm nút Thẻ | Bảng (nhớ bằng localStorage), Mở/Thu gọn tất cả, nút Chi tiết từng dòng (portal) và ghi `data-ntt-label` lên `<td>` từ tiêu đề cột. Không có JS: Card vẫn hiện đủ, chi tiết luôn mở. Chế độ Bảng: bảng cuộn ngang TRONG khung, không làm tràn trang. Build: `npm run build:qbank-cards` trong `js/esm`. |
| `scss/ntt/_feedback.scss` (mục "Thông báo flash") + `js/esm/src/AlertToast.tsx` + `templates/core/notification_base.mustache` | Thông báo flash của Moodle (`#user-notifications`: "Bookmark deleted.", "Post added."…). (1) CSS căn alert cách mép 15px như mọi khối khác trong `#region-main` (trước đó rộng hơn thẻ bên dưới mỗi bên 15px). (2) React island `AlertToast` (gắn bằng template override `core/notification_base`, một host `.ntt-alert-host` sau mỗi alert) đưa thông báo lên góc trên bên phải dạng toast: nội dung được sao chép từ alert gốc (alert gốc chỉ bị ẩn), success/info tự ẩn sau 8/10s (thanh đếm ngược CSS, dừng khi rê chuột hoặc có tiêu điểm bàn phím, không chạy khi chọn giảm chuyển động), warning/error giữ đến khi đóng; nút × hoặc Escape để đóng; `role=status` cho success/info, `role=alert` cho warning/error. Chỉ áp dụng cho alert trong `#user-notifications` (kể cả thông báo thêm bằng JS `core/notification`); alert nằm trong nội dung trang (trạng thái rỗng, cảnh báo form) giữ inline. Không có JS: alert inline hiện lại sau 2s và đã căn đúng. Build: `npm run build:alert-toast` trong `js/esm`. |
| `js/esm/src/QuizPager.tsx` + `js/esm/src/quizPagerEngine.ts` + `templates/mod_quiz/timer.mustache` | Chuyển trang khi làm quiz (Next / Previous / số câu / Back-Forward) **không tải lại trang**: trước đây mỗi lần chuyển trang trình duyệt dựng lại cả tài liệu (khung trắng, navbar, course index, tab thứ cấp hiện trễ, nút Next bị xám). React island `QuizPager` (host nằm trong override `mod_quiz/timer`, ngoài `#responseform` nên không bị thay) chặn submit của form ở giai đoạn capture, gửi **đúng form đó tới đúng `processattempt.php`** bằng `fetch` (PHP lưu bài và điều hướng như cũ), khi kết quả là `attempt.php` của cùng attempt thì chỉ thay phần khác nhau giữa hai trang: nội dung `#responseform` và các nút số câu của khối điều hướng; chạy lại JS của câu hỏi (`qtype_*`, `qbehaviour_*`, `core_question/*`) và chuyển đổi nút gắn cờ; giữ nguyên form, timer đếm ngược, autosave (chỉ tạm dừng trong lúc gửi) và khối changechecker. Cập nhật `document.title`, `history.pushState`, cuộn lên đầu (hoặc tới `#question-…`), đưa tiêu điểm về `#maincontent`, thông báo tiêu đề trang mới qua vùng `aria-live`. Không hiện loading nào. **Tự quay về chuyển trang gốc** (không mất bài) khi: trang đang làm hoặc trang kế tiếp dùng editor/file picker/mô-đun JS lạ (`editor_*`, `tiny_*`, `quizaccess_*`, YUI lạ…), có script/stylesheet mới, kết quả không phải `attempt.php` của attempt này (tóm tắt, review, hết giờ, đăng nhập lại), hoặc lỗi khi áp dụng. Lỗi mạng khi gửi: ở lại trang, bài còn nguyên trong form, hiện `#connection-error` của Moodle, bấm lại được. Nút Check/redo (interactive) và hết giờ vẫn là submit gốc. Lý do dừng/chuyển gốc ghi ở `console.info('[ntt quiz pager] …')`. Build: `npm run build:quiz-pager` trong `js/esm`. |
| `scss/ntt/_quiz-report.scss` + `js/esm/src/QuizReportDashboard.tsx` (+ `quizReportData.ts`, `quizReportModel.ts`, `quizReportCharts.tsx`, `quizReportTable.ts`, `quizReportExport.tsx`) + `classes/hook_callbacks.php` (`add_quiz_report_dashboard`) + chuỗi `qr_*` trong `lang/{en,vi}/theme_ntt.php` | Quiz → Results → **Grades** (`mod/quiz/report.php?mode=overview`): trang cũ có dòng "Attempts: N", form tuỳ chọn dài đẩy bảng xuống dưới màn hình, bảng 15+ cột đầy viền và một biểu đồ cột Chart.js ở cuối trang. Nay: (1) React island `QuizReportDashboard` (hook chỉ thêm nó khi `pagetype = mod-quiz-report` và `mode=overview`) dựng phía trên bảng một khối "Results overview": thẻ số liệu (lượt làm / số học viên có điểm / điểm trung bình / tỉ lệ đạt ≥50% / câu khó nhất) và một thẻ biểu đồ có hai tập dữ liệu (Phân bố điểm, Điểm trung bình theo câu) × ba kiểu (**Cột / Đường / Tròn**), tooltip, phím mũi tên/Home/End/Esc (vùng `aria-live` đọc giá trị), bảng số liệu "Show data table", nút **PNG** (ảnh báo cáo có tiêu đề, chú thích, tên quiz, ngày; luôn dùng bảng màu sáng và nhúng phông) và **CSV** (UTF-8 BOM, mở thẳng bằng Excel). **Không có endpoint PHP hay truy vấn mới**: mọi con số được đọc từ chính HTML Moodle đã in ra (dòng Attempts, hàng Overall average của bảng, bảng dữ liệu `table.chart-output-htmltable` mà Chart.js của Moodle sinh sau khi tải trang nên island theo dõi `.graph` bằng MutationObserver); biểu đồ cũ chỉ bị ẩn bằng CSS. Ít sinh viên (<20 / <100) thì các cột điểm được gộp 4 / 2 dải liền nhau và có chú thích độ rộng mỗi cột. Biểu đồ là SVG tự vẽ (không thêm thư viện), bảng màu một hue xanh đã chạy bộ kiểm tra `validate_palette` của dataviz cho sáng và tối, nhãn tự tránh đè lên cột/đường. (2) Form tuỳ chọn gốc của Moodle (**giữ nguyên trong DOM**, không di chuyển) gập sau nút "Report options" (nhớ trạng thái bằng sessionStorage, tự mở khi form có lỗi) và mở ngay dưới tiêu đề nhờ `order` của flex. (3) Bảng điểm gốc `table#attempts` giữ nguyên sắp xếp/phân trang/chọn nhiều/nút Regrade; island chỉ gắn `data-ntt-col`, `data-ntt-row`, `data-ntt-state`, `--ntt-pct` lên các ô để CSS tô: không viền dọc, tên một dòng + "Review attempt" nhỏ, cột tên dính khi cuộn ngang, ngày và giờ thành hai dòng, trạng thái = chấm màu + chữ, điểm = số đậm + thanh nhỏ theo % điểm tối đa, hàng được tính điểm có vạch trái, hàng trung bình ở cuối. Mọi thứ trả về như cũ khi unmount. Không có JS: trang vẫn đủ như Moodle (form hiện, bảng đã gọn); chỉ trang overview có lớp `ntt-qr-on`; các chế độ Responses/Statistics/Manual grading chỉ nhận phần CSS form + bảng. Lớp CSS `ntt-qr-*`. Build: `npm run build:quiz-report` trong `js/esm`. |
| `scss/ntt/_quiz-landing.scss` + `js/esm/src/QuizLanding.tsx` (+ `quizLandingData.ts`) + `classes/hook_callbacks.php` (`add_quiz_landing`) + chuỗi `ql_*` trong `lang/{en,vi}/theme_ntt.php` | Trang vào quiz (`mod/quiz/view.php`): trước đây là các dòng chữ rời rạc ("Attempts allowed", "Grading method"…), một dòng "Highest grade: x / y." và các lượt làm xếp thành từng thẻ dọc, nút Attempt quiz nằm lẻ loi dưới cùng. Nay: React island `QuizLanding` (hook chỉ thêm khi `pagetype = mod-quiz-view`) dựng (1) thẻ tóm tắt: **vòng điểm** (SVG, phần trăm tính từ chính hai con số Moodle in ra), các thông tin của quiz thành lưới "nhãn – giá trị", ghi chú dạng câu (mật khẩu, thông báo đóng quiz…) tách riêng, biểu đồ cột **điểm theo từng lượt** (từ 2 lượt có điểm, tối đa 12 lượt gần nhất, có tooltip và `aria-label`), thẻ số lượt cho giáo viên (link "Attempts: N" tới báo cáo), dải thông báo khi đang có lượt làm dở / quá hạn; nút bắt đầu / tiếp tục của Moodle trở thành chân thẻ; (2) bảng "Các lượt làm của bạn" thay cho các thẻ: cột lấy từ đúng các nhãn Moodle in ra (nên đúng với mọi ngôn ngữ và với quiz ẩn điểm / ẩn feedback), trạng thái = chấm/pill màu, ngày giờ hai dòng, điểm = số đậm + thanh nhỏ, link Review; dưới 70rem (điện thoại, tablet, drawer mở) bảng tự thành lưới thẻ nhờ container query. **Không có endpoint PHP hay truy vấn mới** và **không di chuyển nút bắt đầu cùng form `#mod_quiz_preflight_form`** (hộp thoại xác nhận thời gian / mật khẩu của Moodle vẫn gắn trực tiếp vào nút gốc, chỉ được CSS trang trí lại). Tên trạng thái được hook truyền từ `get_string('state…', 'quiz')` để so khớp với ô "Status" của Moodle mà không phụ thuộc ngôn ngữ; phần Moodle không hiểu được thì để nguyên. Các node bị thay chỉ ẩn bằng thuộc tính `data-ntt-ql-hidden`, unmount trả lại nguyên trạng. Không có JS (hoặc island lỗi): trang hiện đầy đủ như Moodle (lớp `ntt-ql-pending` tự gỡ sau 1,5 giây). Lớp CSS `ntt-ql-*`; các biến `--ntt-qp-*` dùng chung với trang tóm tắt `mod-quiz-summary`. Build: `npm run build:quiz-landing` trong `js/esm`. |
| `scss/ntt/_quiz-summary.scss` + `js/esm/src/QuizSummary.tsx` (+ `quizSummaryData.ts`) + `classes/hook_callbacks.php` (`add_quiz_summary`) + chuỗi `qs_*` trong `lang/{en,vi}/theme_ntt.php` | Trang "Summary of attempt" trước khi nộp bài (`mod/quiz/summary.php`): trước đây là một bảng ba cột (câu, trạng thái, điểm) với hàng tiêu đề section trống, hai nút Return / Submit xếp dọc giữa trang và không có gì cho biết còn bao nhiêu câu chưa làm. Nay: React island `QuizSummary` (hook chỉ thêm khi `pagetype = mod-quiz-summary`) dựng phía trên bảng một thẻ: (1) banner trạng thái (vàng "Some questions are not answered yet" kèm link **Go to question N** tới câu đầu tiên chưa trả lời; xanh khi đã trả lời hết; xanh dương chỉ để xem lại khi quiz điều hướng tuần tự hoặc lượt đã quá hạn, vì khi đó không còn quay lại được), (2) ba con số **đã trả lời / chưa trả lời / gắn cờ** và thanh tiến độ, (3) lưới **ô câu hỏi** (44px, bấm được, gom theo section khi quiz có section có tên): đã trả lời = nền xanh nhạt + dấu tick, chưa trả lời = viền nét đứt, "Incomplete answer" = hổ phách + dấu "!", đã chấm = xanh lá / đỏ / hổ phách (quiz tương tác hiện đúng sai ngay), cờ ở góc trên phải; trạng thái không bao giờ chỉ dựa vào màu (biểu tượng + chữ cho trình đọc màn hình: "Question 3, Answer saved, Flagged"), kèm bảng chú giải chỉ gồm các biểu tượng thật sự xuất hiện, (4) nút **Show / Hide question details** mở bảng gốc của Moodle (thu gọn lúc đầu để quiz dài không đẩy nút Submit xuống cuối trang). **Không có endpoint PHP hay truy vấn mới**: số liệu và đường dẫn lấy từ chính bảng `table.quizsummaryofattempt` Moodle đã in; trạng thái đọc từ lớp CSS của hàng (`notyetanswered`, `answersaved`, `invalidanswer`, `correct`...) nên đúng mọi ngôn ngữ. Hai form "Return to attempt" / "Submit all and finish", hộp xác nhận "Submit all your answers and finish?" và đồng hồ đếm ngược vẫn là của Moodle, không bị di chuyển hay dựng lại; CSS chỉ cho ba khối này nằm cùng một hàng (Return bên trái, đồng hồ giữa, Submit bên phải; điện thoại: xếp dọc, nút full chiều rộng). Bảng gốc chỉ ẩn bằng `data-ntt-qs-hidden`, unmount trả lại nguyên trạng. Không có JS (hoặc island lỗi): lớp `ntt-qs-pending` tự gỡ sau 1,5 giây, trang là bảng của Moodle đã gọn (bỏ hàng section trống, chấm màu ở cột Status, hàng nút cùng hàng). Dùng chung biến `--ntt-qp-*` với trang vào quiz. Lưu ý: ở chế độ tối Boost gạch chân mọi liên kết trong `#region-main` bằng luật có độ ưu tiên 1-6-1, nên các liên kết dạng nút (ô câu hỏi, "Go to question", Review, ô số lượt) dùng selector `body#<id> #region-main .lớp` để thắng. Build: `npm run build:quiz-summary` trong `js/esm`. |
| `scss/ntt/_quiz.scss` (khối "Hàng nút Back") | Trang làm bài / tóm tắt / xem lại quiz trên điện thoại tràn ngang 4px (390px -> 394px) vì hàng nút "Back" của Moodle nằm trong `.row` Bootstrap có lề âm 12px trong khung chỉ đệm 8px. Bỏ lề âm và đệm của ô con: nút vẫn nằm đúng chỗ, hết thanh cuộn ngang. |
| `scss/ntt/_messages.scss` + `js/esm/src/MessagesEmpty.tsx` + `classes/hook_callbacks.php` (`add_messages`) + chuỗi `msg_*` trong `lang/{en,vi}/theme_ntt.php` | Trang Messages (`message/index.php`). Trước đây: khung `.message-app` cố định 400px (nửa dưới màn hình trống, danh sách và hội thoại chỉ thấy ~3 dòng), điện thoại chia hai cột 33%/66% nên ô Search bị cắt còn "Sec" và hội thoại chỉ rộng ~250px, ô bên phải xám trống không một chữ cho tới khi chọn hội thoại, rê chuột vào hội thoại thì cả hàng thành xanh đặc chữ trắng, bong bóng tin nhắn rộng hết ô (cả tin của mình lẫn tin nhận), chế độ tối ba tầng nền lệch nhau. Nay: **chỉ CSS** cho phần lớn: khung cao theo màn hình (`100dvh` trừ thanh trên và các lề, tối thiểu 26rem, tối đa 56rem), `.row` không xuống dòng nên hai cột luôn cao đúng bằng khung (trước đó ô soạn tin bị đẩy ra ngoài), cột trái 18–25rem cuộn riêng, cột phải lấy phần còn lại, rê chuột / focus vào hội thoại dùng nền nhạt của màu chính, bong bóng tối đa 36rem, tin của mình bên phải (nền nhạt màu chính), tin nhận bên trái (nền thẻ), bỏ đuôi bong bóng, ba tầng nền dùng token (`--ntt-msg-pane`, `--ntt-msg-stage`...). **Điện thoại (dưới `md`): một cột** — chưa mở hội thoại thì chỉ danh sách toàn chiều rộng, mở rồi thì chỉ hội thoại. Moodle chỉ vẽ nút quay lại cho hội thoại mở từ liên kết (`data-from-panel="false"`); hội thoại, Danh bạ và Cài đặt mở từ danh sách thì KHÔNG có (vì trên màn hình rộng danh sách nằm cạnh), nên island `MessagesEmpty` thêm nút "Back to Messages" mang thuộc tính `data-route-back` (Moodle xử lý click như nút của nó), CSS chỉ hiện khi đầu đang mở không có nút quay lại của Moodle, và sau khi quay lại thì chuyển focus khỏi ô Search để bàn phím ảo không bật lên. Chế độ một cột CHỈ bật khi island đã chạy (`body.ntt-msg-on`): script lỗi thì giữ hai cột của Moodle chứ không để người dùng kẹt trong hội thoại. Island còn thêm lời nhắn "Chọn một cuộc trò chuyện" + nút "Tìm người" vào ô bên phải khi chưa mở gì (hiện sau 0,5 giây để mở thẳng `?id=...` không bị nháy; CSS tự ẩn khi Moodle bỏ `.hidden` của một view bất kỳ, không cần theo dõi DOM), và gỡ `aria-hidden="true"` mà template của Moodle đặt lên cả vùng nhắn tin và không bao giờ gỡ trên trang này (trình đọc màn hình thấy trang trống; gắn lại khi island dỡ). Mọi quy tắc nằm dưới `body#page-message-index` nên ngăn kéo Messages (`.drawer .message-app`, dùng chung markup) KHÔNG đổi. Còn hai lỗi markup của chính Moodle mà theme không sửa: tablist của Danh bạ (`li[tabindex]` trong `role=tablist`) và liên kết nằm trong tin nhắn `role=checkbox`. Build: `npm run build:messages-empty` trong `js/esm`. |
| `scss/ntt/_logout.scss` + `js/esm/src/LogoutDialog.tsx` | Bấm "Log out" hiện hộp xác nhận trượt từ trên xuống (`<dialog>`: giữ focus, Esc, bấm ra ngoài để huỷ); xác nhận thì đi đúng liên kết có sesskey của Moodle. Không có JS thì đăng xuất ngay như cũ. Trang `login/logout.php` (sesskey cũ) hiển thị cùng kiểu. Build: `npm run build:logout-dialog`. |
| `js/esm/src/NavLoading.tsx` + `templates/core/local/toast/wrapper.mustache` + khối cuối `scss/ntt/_feedback.scss` | Phản hồi khi chuyển trang bằng link điều hướng (menu chính, tab thứ cấp, course index, breadcrumb, phân trang, link mở hoạt động/khoá học): trước đây trang đứng yên rồi chớp trắng và dựng lại từng mảnh. React island `NavLoading` (host nằm trong override `core/local/toast/wrapper`, partial này có trên mọi trang Boost) **chỉ là phần hiển thị, PHP vẫn chạy như cũ** (vẫn là một lần tải trang bình thường): khi bấm link thì ngay lập tức hiện thanh tiến trình mảnh dưới navbar và một lớp trong suốt phủ cả trang (khoá thao tác, tránh bấm đôi); nếu máy chủ trả lời chậm hơn 0,3 giây thì thêm skeleton + vòng xoay phủ vùng `[role=main]` (`aria-busy`, vùng `aria-live` đọc "Loading..."). Trang nhanh chỉ thấy thanh mảnh. Vòng đời: gỡ hết khi `pageshow` (Back/bfcache), phím Esc, hoặc sau 8 giây trang chưa được thay (tải file, huỷ "rời trang?"); unmount gỡ listener và timer. **Không làm gì** với: trang làm quiz (`page-mod-quiz-attempt`, do `QuizPager` lo), form có thay đổi chưa lưu (`data-form-dirty="true"`), Ctrl/Shift/Alt/Cmd/click giữa, `target` khác `_self`, `download`, link `#`, khác origin, `pluginfile.php`/`draftfile.php`/`webservice`/`/lib/`, `download=`/`dataformat=`/`export=` trong query, mô-đun `resource`/`url`/`scorm`/`lti`/`imscp`, các nút mở menu/modal (`data-bs-toggle`, `data-action`, `aria-expanded`…) và link mà script khác đã `preventDefault` (bảng động, report builder). Tôn trọng `prefers-reduced-motion` (không shimmer, thanh tĩnh). `QuizPager` dùng lại thanh tiến trình mảnh này **chỉ khi máy chủ phản hồi quá 0,7 giây** (không skeleton, không khoá). Lưu ý: React runtime nay được nạp ở mọi trang (có cache). Build: `npm run build:nav-loading` (và `build:quiz-pager`) trong `js/esm`. |
| `scss/ntt/_calendar-course.scss` (khối "ô chọn khoá học có CÙNG giao diện với nút Month") | Trang Calendar: ô chọn khoá học (`select.cal_courses_flt`, markup và JS `core_calendar/calendar` giữ nguyên) trước đây khác nút "Month" ở cả hộp đóng (viền nhạt hơn, chữ thường, mũi tên to) lẫn danh sách thả xuống (popup gốc của trình duyệt: nền xanh hệ điều hành, góc vuông). CSS không tô được popup của `<select>` gốc nên dùng `appearance: base-select` (Chrome/Edge 135+) — vẫn là `<select>` thật nên bàn phím, đọc màn hình, trình chọn trên điện thoại và sự kiện `change` không đổi. Hộp đóng dùng đúng biến `--bs-btn-*` của `.btn-outline-secondary` (`@extend`, nên sáng/tối đổi theo nút Month), chữ 600, chevron FontAwesome 9px của `.dropdown-toggle::after`. Popup = `.dropdown-menu`: nền `--bs-body-bg`, viền `--ntt-border`, bo 8px, đệm dọc .5rem, rộng tối thiểu 10rem, không bóng đổ; mục = `.dropdown-item` (.875rem, đệm .25rem 1rem, hover `--ntt-primary-soft`, mục đang chọn `--ntt-primary` chữ trắng, bỏ dấu tích). Trình duyệt chưa hỗ trợ `base-select` thì `@supports` bỏ qua cả khối và giữ `<select>` như cũ. |
| `js/esm/src/CalendarFit.tsx` + khối cuối `scss/ntt/_calendar-course.scss` + `templates/core_calendar/calendar_month.mustache` | Trang Calendar (lưới tháng): Boost đặt cứng chiều cao ô ngày 11.5em (~184px) nên một tháng cao ~1000px và luôn phải cuộn. Nay chiều cao ô lấy từ biến CSS `--ntt-cal-cell-h`: island React `CalendarFit` (không vẽ gì, chỉ đo DOM) tính chỗ còn lại dưới đầu trang và đặt biến trên `#region-main` mỗi khi đổi cỡ cửa sổ / đổi tháng / đổi khoá học (ResizeObserver + MutationObserver, có debounce); chưa chạy JS thì CSS dùng ước lượng theo `100dvh`. Ô nhỏ lại thì không đủ chỗ cho mọi sự kiện: island ẩn phần dư bằng thuộc tính riêng `data-ntt-fit="hidden"` (không đụng `data-event-folded` của Moodle) và đổi chữ nút "N more" của Moodle cho đúng số còn ẩn (chuỗi đã dịch truyền qua `data-more` của template, `{$a}` = `__n__`); bấm vào vẫn mở xem ngày bằng chính liên kết của Moodle. Sự kiện đổi sang chip một dòng, viền trái theo màu loại sự kiện (đúng bảng màu "Events key"), số ngày canh giữa trong vòng 1.75rem, hôm nay là vòng đặc `--ntt-primary`. Giới hạn: ô tối thiểu 74px nên màn hình rất thấp (≲ 720px) hoặc tháng 6 tuần vẫn phải cuộn một chút; đến 768px Moodle dùng chế độ điện thoại riêng (ẩn sự kiện, ô vuông) và được giữ nguyên. Build: `npm run build:calendar-fit`. PHP không đổi. |
| `scss/ntt/_profile.scss` (pill "Profile overview") | Trang cá nhân: bấm một pill ở thanh "Profile overview" không còn tạo gạch dưới dày hơn ở đáy pill (bỏ `box-shadow: inset 0 -2px` của `aria-current="location"`). Pill vẫn đổi màu viền như khi rê chuột và vẫn có viền tiêu điểm 2px khi dùng bàn phím; `aria-current` giữ nguyên cho trình đọc màn hình. |
| `scss/ntt/_login.scss` | Trang đăng nhập: thẻ ở giữa trang, ô nhập, nút, thông báo lỗi. |
| `templates/core/login_layout.mustache` | Ghi đè khung trang đăng nhập: bỏ nửa trái (ảnh nền, khung "Welcome to Moodle", số liệu), chỉ còn một thẻ biểu mẫu. Chỉ là HTML, biểu mẫu `core/loginform` giữ nguyên. |
| `fonts/be-vietnam-pro/` | Phông (giấy phép OFL 1.1, xem `OFL.txt` và `thirdpartylibs.xml`). |
| `settings.php` | Trang cài đặt: màu thương hiệu, SCSS thô (để chỉnh nhanh mà không sửa tệp). Moodle 5.3 tạo sẵn trang này ở trạng thái ẩn nên tệp phải gán `$settings->hidden = false`, nếu không liên kết "Edit theme settings 'NTT'" báo "Section error" (404). |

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

Nút "Month overview" được React **portal** vào dải điều khiển của trang (cùng hàng với ô Month / All courses / New event; CSS ở `_calendar-course.scss` canh cùng chiều cao 40px, thẳng hàng với tiêu đề và lưới). Không tìm thấy dải điều khiển thì nút vẫn hiển thị tại chỗ cũ.

Mã nguồn nằm tại `js/esm/src/CalendarQuickView.tsx`. Build tái lập: từ `js/esm/` chạy
`npm ci && npm run build:calendar`; React/runtime dùng ESM của Moodle, DayPicker và date-fns được
bundle. Các giấy phép MIT nằm trong `js/esm/licenses/`. Template override
`templates/core_calendar/calendar_month.mustache` cần so sánh với Moodle khi nâng cấp. Xóa cache
sau khi triển khai. Kiểm tra browser fixture `deploy/tests/test-moodle-calendar-react.mjs`; CI Compose
có kiểm tra tích hợp với Moodle thật.

### Khung trong suốt và hạn chế xung đột CSS

Profile (bao gồm điều hướng React) có nền trong suốt, viền và góc bo trên một
canvas chung để chữ luôn rõ. Drawer profile desktop và hai block điều hướng/cài đặt
trong suốt; drawer overlay trên mobile vẫn có nền đặc để không nhìn xuyên chữ phía
sau. React đánh dấu mục điều hướng vừa được nhấn bằng viền và `aria-current`; không
thay thế các liên kết/nội dung Moodle. Các vùng nội dung quiz, thanh tab React, bảng danh sách môn ở tổng quan điểm,
phần câu hỏi quiz/preview và các section, activity thông thường của khóa học dùng nền
trong suốt và viền, nhưng để nguyên màu
trạng thái đúng/sai, cảnh báo, các phần tử kéo-thả và ô bảng sticky (cần nền đặc khi
cuộn). Các override cũ trên `.card`, `.table`, `.alert` toàn cục đã được bỏ khỏi
`_surfaces.scss`; plugin, nội dung do người dùng tạo và các trang khác có thể vẫn dùng
style riêng để đảm bảo ngữ nghĩa và độ tương phản.

Đây **không phải 100% giao diện Moodle được viết bằng React**: form, quiz, cây profile,
drawer và nhiều trang vẫn do Moodle/PHP dựng. Các React island nâng cấp giao diện; CSS
được giới hạn theo trang/thành phần và hoạt động cả khi React chưa tải. Chuyển toàn bộ
Moodle sang React đòi hỏi dự án frontend riêng và tích hợp đầy đủ các API, trạng thái,
quyền, plugin và fallback, vượt phạm vi thay đổi theme mà giữ nguyên hành vi.

Kiểm tra `deploy/tests/test-moodle-neutral-surfaces.mjs` (fixture, không phải E2E),
`test-moodle-profile-react.mjs` (React), `test_moodle_theme_scss.php` (scssphp thực của
Moodle). CI Compose có kiểm tra profile, khóa học, tổng quan điểm và trang quiz rỗng
thật; chưa thay thế test làm bài hoặc nộp quiz.

### Grader report & Private files

The grader remains Moodle's own table and grading form; NTT only refines its
borders and spacing. A small React button in the Moodle footer toggles compact
rows for the current page without changing grades or preferences. Sticky cells
keep opaque surfaces for legibility when scrolling. Private files uses a smaller
header avatar; the Moodle file manager remains unchanged.

Private files keeps Moodle's file manager and upload form. Decorative page and
manager surfaces are transparent with borders; drag/upload and selected states
remain Moodle-owned. When the file list actually overflows, a small React control
can increase its visible height. Shared table chrome no longer imposes a tinted
header or opaque responsive wrapper, while admin list tables use transparent
base/stripe colours. Special plugin status and sticky surfaces are intentionally
not forced transparent; this is not a claim that every Moodle plugin/page has
been manually audited.

The course heading uses the content's logical starting edge. The drawer's current
item uses bold, coloured text without a decorative border (keyboard focus remains
visible). Grader, custom reports index and preferences use scoped transparent
surfaces; the grader's sticky/average cells stay opaque and grading states retain
their colours. The React grader footer shows the number of student rows on the
current page and toggles compact spacing; Moodle still owns the table and forms.

`deploy/tests/test-moodle-real-grade-save.mjs` is run only inside disposable
Compose CI: it exercises Moodle's edit switch and quick-grade form, checks that
an invalid sesskey is rejected, saves a numeric grade, reloads, verifies an
unmodified student's grade, and uses the native sort menu. The CI shell also
checks both values directly in Moodle's database. It does not test every grade
type, permission combination, activity or concurrent edit scenario.
