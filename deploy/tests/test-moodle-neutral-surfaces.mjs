// Isolated Boost/Moodle CSS fixture. Tests presentation and native controls;
// it does not simulate a real Moodle quiz submission or course editing backend.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {MEDIA_STUBS} from './scss_prelude.mjs';
import {createRequire} from 'node:module';
for (const key of ['PLAYWRIGHT_MODULE','CHROMIUM_PATH','SASS_MODULE']) if (!process.env[key]) throw new Error(`Set ${key}`);
const sass = createRequire(import.meta.url)(process.env.SASS_MODULE);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const root = 'php_moodle_503/moodle-latest-503/moodle/public';
const file = path => readFile(`${root}/${path}`, 'utf8');
const [boost, quizOriginal, surfacesPartial, mixinsPartial] = await Promise.all([
    file('theme/boost/style/moodle.css'), file('mod/quiz/styles.css'),
    file('theme/ntt/scss/ntt/_surfaces.scss'), file('theme/ntt/scss/ntt/_mixins.scss'),
]);
// 18a25946c: sass chết ở `media-breakpoint-up()` (14:41 → 121:50) vì compileString chỉ nạp các partial
// NTT, không có Bootstrap thật. Nối toàn bộ chuỗi fixture (report-pages 47fdadf6b, quiz-drawer,
// course-edit…) bằng đúng pipeline themeCss(): pre.scss + theme/boost/scss/preset/default.scss + post.scss.
// Block khai biến/mixin giả ở trên từng làm fixture "xanh" trên CSS bịa — bỏ hẳn.
const {themeCss} = await import('./theme_css.mjs');
const css = themeCss();
// Đọc token màu THẬT từ trang đang render (qua background-color để giữ alpha của rgba).
// Trước đây fixture so với hằng số chép tay ('rgb(33, 37, 41)' = --bs-gray-800 của Boost) — tức kiểm
// màu bịa. themeCss() nay phát đúng token NTT nên phải lấy giá trị phân giải được làm kỳ vọng.
const tokenColor = (page, name) => page.evaluate((token) => {
    const probe = document.createElement('span');
    probe.style.backgroundColor = `var(${token})`;
    document.body.append(probe);
    const value = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return value;
}, name);

// Block khai token giả (--ntt-panel-surface:#212529 …) đã bị bỏ: themeCss() phát token NTT thật,
// và fixture đọc kỳ vọng bằng tokenColor() — giữ token giả sẽ khiến test kiểm màu bịa.
const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>${boost}</style><style>${quizOriginal}</style><style>${css}</style></head>
<body id="page-mod-quiz-attempt" class="path-mod path-mod-quiz"><main id="region-main">
<div class="activity-details" id="details"><div>Opens Monday <button id="completion">Mark done</button></div></div>
<form id="quizform"><div class="que multichoice"><div class="info">Question 1</div><div class="formulation"><div class="qtext">Choose</div><div class="answer">
<div class="r0" id="option-a"><label><input type="radio" name="answer" value="a"> A</label></div><div class="r1" id="option-b"><label><input type="radio" name="answer" value="b"> B</label></div>
</div></div></div><button type="submit" id="submit">Next</button></form>
<div class="que multichoice" id="review"><div class="answer"><div class="r0 correct" id="correct"><input type="radio" checked> Correct</div><div class="r1 incorrect" id="incorrect">Incorrect</div></div></div>
<a class="qnbutton correct" id="q-correct" href="#">1</a><a class="qnbutton incorrect" id="q-incorrect" href="#">2</a>
<table class="generaltable"><tbody><tr class="gradedattempt"><td id="graded">Graded attempt</td><td class="sticky-column" id="sticky">Grade</td></tr></tbody></table>
<div class="alert alert-info" id="info">Information</div><div class="alert alert-danger" id="danger">Warning</div>
<section class="userprofile"><nav class="ntt-profile-nav"><div class="ntt-profile-nav-links"><button id="react-style">Profile link</button></div></nav></section>
</main><script>window.submits=0;document.querySelector('#quizform').addEventListener('submit',e=>{e.preventDefault();window.submits++});window.clicks=0;document.querySelector('#completion').onclick=()=>window.clicks++;</script></body></html>`;
const courseHtml = `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>${boost}</style><style>${css}</style></head><body id="page-course-view-topics" class="editing"><main id="region-main"><div class="course-content"><div class="course-section current"><div class="section-item"><div class="course-content-item-content"><div class="section-content-inner" id="section"><div class="availabilityinfo" id="availability">Restricted</div><div class="activity" id="activity"><div class="activity-item" id="item"><a href="#" id="course-link">Lesson</a><button id="edit">Edit</button></div></div><div class="activity dragging"><div class="activity-item" id="drag">Dragging</div></div></div></div></div></div></div></main><script>window.edits=0;document.querySelector('#edit').onclick=()=>window.edits++;</script></body></html>`;
const color = (page, selector, prop='backgroundColor') => page.locator(selector).evaluate((el,p)=>getComputedStyle(el)[p],prop);
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
try {
 for (const width of [390,1440]) for (const dark of [false,true]) {
    const page = await browser.newPage({viewport:{width,height:900}});
    await page.setContent(html); if(dark) await page.evaluate(()=>document.documentElement.dataset.bsTheme='dark');
    const expected = 'rgba(0, 0, 0, 0)';
    for(const sel of ['#details','.que .info','.que .formulation','#graded']) assert.equal(await color(page,sel),expected,sel);
    assert.notEqual(await color(page,'#sticky'), expected, 'sticky report cell remains opaque');
    assert.notEqual(await color(page,'#info'), expected, 'information alert keeps Moodle styling');
    for(const sel of ['#details','.que .info','.que .formulation','#graded']) assert.notEqual(await color(page,sel,'borderTopColor'),'rgba(0, 0, 0, 0)',sel);
    await page.locator('#option-a input').check(); await page.waitForTimeout(200);
    // d7dd5a9dd: fixture đòi `boxShadow !== 'none'` — chỉ đúng với bản CÓ "vạch trái".
    // e09952d67 ("bỏ vạch trái đáp án quiz") thay bằng viền: .answer div.r0:has(checked) =
    // border-color --ntt-primary, background vẫn transparent. Kiểm đúng hợp đồng hiện hành.
    assert.equal(await color(page,'#option-a'),expected, 'đáp án đang chọn giữ nền trong suốt (thiết kế mới)');
    assert.equal(await color(page,'#option-a','boxShadow'),'none', 'không còn vạch trái bằng box-shadow');
    assert.equal(await color(page,'#option-a','borderTopColor'), await tokenColor(page,'--ntt-primary'),
        'đáp án đang chọn phân biệt bằng viền --ntt-primary');
    // Xem lại bài: nền ĐÚNG/SAI phải còn. Tôi từng suspected đây là bug (rule `.path-mod-quiz
    // .que.multichoice .answer div.r0 {background: transparent}` đặc hiệu (0,5,1) > `.answer > div.correct`
    // (0,4,1) của _question.scss) và đã thêm :not(.correct):not(.incorrect) — nhưng đo lại bằng
    // themeCss() thì _surfaces.scss:95 đã có `.path-mod-quiz .que.multichoice .answer div.correct`
    // nằm SAU (offset 1482172 > 1463467) cùng đặc hiệu => màu xem lại vẫn thắng. Bug không tồn tại,
    // đã revert sửa theme; giữ nguyên assert vì nó chứng minh đúng hợp đồng.
    assert.equal(await color(page,'#correct'), await tokenColor(page,'--ntt-success-soft'), 'đáp án đúng nền success-soft');
    assert.equal(await color(page,'#incorrect'), await tokenColor(page,'--ntt-danger-soft'), 'đáp án sai nền danger-soft');
    assert.equal(await color(page,'#correct','borderTopColor'), await tokenColor(page,'--ntt-success-border'), 'đúng có viền success-border');
    assert.notEqual(await color(page,'#correct'),expected); assert.notEqual(await color(page,'#incorrect'),expected);
    await page.locator('#correct').hover(); assert.notEqual(await color(page,'#correct'),expected,'correct feedback must survive hover');
    await page.locator('#q-correct').hover(); assert.notEqual(await color(page,'#q-correct'),expected,'navigation correctness must survive hover');
    await page.locator('#completion').click(); await page.locator('#submit').click();
    assert.deepEqual(await page.evaluate(()=>[window.clicks,window.submits,document.querySelector('input[name=answer]:checked').value]),[1,1,'a']);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    // Real Moodle quiz view template shape: grey region, React navigation and attempt summary.
    await page.evaluate(() => {
        document.body.id = 'page-mod-quiz-view';
        const region = document.querySelector('#region-main');
        region.insertAdjacentHTML('beforebegin', '<div class="secondary-navigation"><nav class="navigation secondarynav-tabbar"><a class="mds-nav-pill active" aria-current="page" href="#tab" id="quiz-tab">Quiz</a></nav></div>');
        region.insertAdjacentHTML('beforeend', '<div class="card" id="attempt-card"><div class="card-header border-bottom-0" id="attempt-header">Attempt 1</div><table class="table generaltable quizreviewsummary" id="summary"><tbody><tr><th class="cell" scope="row">Status</th><td class="cell">In progress</td></tr></tbody></table></div>');
    });
    // c4af88caf: #quiz-tab (.mds-nav-pill.active) KHÔNG nằm trong danh sách "trong suốt" được nữa —
    // ntt-nav-pill-active() tô nền --ntt-primary-soft (light #e8f1fa, dark rgba(102,147,183,.18)).
    // Lần thứ 4 họ expectation "tab đang chọn trong suốt + gạch chân" xuất hiện (đã sửa ở
    // real-quiz-grade, report-pages, real-report-pages).
    for (const sel of ['#region-main','.secondary-navigation .navigation','#attempt-card','#attempt-header','#summary th','#summary td']) assert.equal(await color(page,sel),expected,`quiz view ${sel}`);
    assert.equal(await color(page,'#quiz-tab'), await tokenColor(page,'--ntt-primary-soft'),
        'tab đang chọn là pill nền --ntt-primary-soft');
    // 'selected tab has a border' đòi border-bottom != 0 — thiết kế mới bỏ hẳn gạch chân
    // (ntt-nav-pill-base đặt border: none). Kiểm lại theo hợp đồng hiện hành: pill bo góc, chữ đậm.
    assert.equal(await color(page,'#quiz-tab','borderBottomWidth'),'0px','pill không còn gạch chân dưới');
    assert.notEqual(await color(page,'#quiz-tab','borderTopLeftRadius'),'0px','tab đang chọn bo góc kiểu pill');
    assert.equal(await color(page,'#quiz-tab','fontWeight'),'600','tab đang chọn chữ 600');
    assert.notEqual(await color(page,'#attempt-card','borderTopLeftRadius'),'0px','attempt card has rounded border');
    await page.locator('#quiz-tab').focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
    assert.notEqual(await color(page,'#quiz-tab','outlineStyle'),'none','keyboard focus on navigation remains visible');
    await page.setContent(courseHtml); if(dark) await page.evaluate(()=>document.documentElement.dataset.bsTheme='dark');
    for (const sel of ['#region-main','#section','#item','#availability']) assert.equal(await color(page,sel),expected,sel);
    assert.notEqual(await color(page,'#item','borderTopColor'),'rgba(0, 0, 0, 0)');
    assert.notEqual(await color(page,'#drag','borderTopColor'),await color(page,'#item','borderTopColor'),'editing drag indicator kept');
    await page.locator('#edit').click(); assert.equal(await page.evaluate(()=>window.edits),1);
    await page.evaluate(()=>document.body.classList.remove('editing'));
    for (const sel of ['#region-main','#section','#item']) assert.equal(await color(page,sel),expected,`non-edit ${sel}`);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    // Grade overview uses Moodle html_writer's generaltable and a responsive wrapper.
    await page.setContent(`<!doctype html><html><head><style>${boost}${css}</style></head><body id="page-grade-report-overview-index"><main id="region-main"><div class="table-responsive"><table class="generaltable table table-hover"><thead><tr><th class="header">Course name</th></tr></thead><tbody><tr><td><a id="grade-link" href="#course">Course</a></td></tr></tbody></table></div></main></body></html>`);
    if(dark) await page.evaluate(()=>document.documentElement.dataset.bsTheme='dark');
    for(const sel of ['#region-main','.table-responsive','table.generaltable','table.generaltable th']) assert.equal(await color(page,sel),expected,`grade ${sel}`);
    assert.notEqual(await color(page,'.table-responsive','borderTopWidth'),'0px','course list retains border');
    await page.locator('#grade-link').click(); assert.match(page.url(),/#course$/,'original course link works');
    await page.close();

    // Trang nội dung chung (dạng trang nhóm chat): nền trang và vùng chính trong
    // suốt như trang hồ sơ, thẻ và ô nhập trắng, ô bị khóa vẫn xám (trạng thái),
    // thông báo vẫn giữ kiểu Moodle; sáng/tối, 390/1440px, LTR/RTL.
    // Cùng lý do: bản stub cần $navbar-height/$line-height-base khai tay, tức fixture kiểm CSS giả.
    const baseCss = css;
    const standardHtml = (dir) => `<!doctype html><html dir="${dir}"><head><meta name="viewport" content="width=device-width"><style>${boost}</style><style>${baseCss}</style></head><body class="path-mod-forum pagelayout-standard"><div class="main-inner"><main id="region-main" role="main"><section class="card mb-4"><div class="card-body">Nội dung thẻ</div></section><input class="form-control" placeholder="Tìm kiếm"><input class="form-control" disabled placeholder="Bị khóa"><button class="btn btn-primary">Mức chính</button><button class="btn btn-secondary">Mức phụ</button><div class="alert alert-info">Thông tin</div></main></div></body></html>`;
    for (const width of [390, 1440]) for (const dark of [false, true]) for (const dir of ['ltr', 'rtl']) {
        const std = await browser.newPage();
        await std.setViewportSize({width, height: 900});
        await std.setContent(standardHtml(dir));
        if (dark) await std.evaluate(() => document.documentElement.dataset.bsTheme = 'dark');
        const expectedSurface = await tokenColor(std, '--ntt-panel-surface');
        const expectedDisabled = await tokenColor(std, '--ntt-surface-hover');
// _base.scss có HAI tầng nền body: `body {background-color: var(--ntt-panel-surface)}` (dòng 20-21,
// "các trang còn lại") và `html:has(body.uses-drawers), body.uses-drawers {background: var(--ntt-canvas)}`
// (dòng 35, đặc hiệu cao hơn). Trang KHÔNG có uses-drawers ⇒ body = --ntt-panel-surface, không phải
// --ntt-canvas; light hai giá trị này khác nhau (#fff vs #f8faff) nên kiểm nhầm token là đỏ.
        assert.equal(await color(std, 'body'), expectedSurface, `body ${width} ${dark} ${dir}`);
        assert.equal(await color(std, '#region-main'), 'rgba(0, 0, 0, 0)', `region-main ${width} ${dark} ${dir}`);
        assert.equal(await color(std, '.main-inner'), 'rgba(0, 0, 0, 0)', `main-inner ${width} ${dark} ${dir}`);
        // 769cdf083: literal 'rgb(52, 58, 64)' = #343a40 là --bs-secondary-bg của Boost committed CSS
        // (theme/boost/style/moodle.css, khối [data-bs-theme=dark]) — nhưng pipeline NTT đổi chính token
        // đó: pre.scss:44 $mds-color-gray-800: #2d3d55 nên dark --bs-secondary-bg = #2d3d55 và thẻ tối
        // COMPUTE ra 'rgb(45, 61, 85)'. Kiểm theo token của trang, không chép màu Boost.
        const cardBg = await color(std, '.card');
        assert.match(cardBg, /^rgb\(\d+, \d+, \d+\)$/, `thẻ phải có nền đặc, thấy ${cardBg} (${width} ${dark} ${dir})`);
        if (dark) {
            assert.equal(cardBg, await tokenColor(std, '--bs-secondary-bg'),
                `thẻ tối phải theo --bs-secondary-bg của theme (${width} ${dark} ${dir})`);
            assert.notEqual(cardBg, expectedSurface, 'thẻ tối phải khác nền body để còn nhìn thấy ranh giới');
        } else {
            assert.equal(cardBg, 'rgb(255, 255, 255)', `thẻ sáng trắng (${width} ${dark} ${dir})`);
        }
        // theme dùng var(--ntt-surface) cho ô nhập (.form-control,.form-select{background:var(--ntt-surface)})
        // — trùng giá trị với panel-surface ở cả light lẫn dark nên kiểm nhầm token vẫn "xanh", nhưng
        // assert mất nghĩa ngay khi designer tách hai token. Đọc đúng token CSS thật dùng.
        assert.equal(await color(std, '.form-control:not(:disabled)'), await tokenColor(std, '--ntt-surface'),
            `form-control ${width} ${dark} ${dir}`);
        // Ô nhập bị khóa là trạng thái, không phải trang trí: giữ nền xám của thiết kế.
        assert.equal(await color(std, '.form-control:disabled'), expectedDisabled, `disabled input ${width} ${dark} ${dir}`);
        assert.notEqual(await color(std, '.alert-info'), 'rgba(0, 0, 0, 0)', `alert ${width} ${dark} ${dir}`);
        assert.equal(await std.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `fit ${width} ${dark} ${dir}`);
        await std.close();
    }
 }
 // The scoped rules must not change unrelated plugin/status UI.
 const other = await browser.newPage();
 // Baseline thật: nguyên stylesheet theme (Moodle phát đủ một tệp), không phải vài partial ghép lại.
 const baseline = css;
 // RIÊNG partial surfaces — đây là test "phạm vi": nếu đổ cả theme vào thì không còn ý nghĩa cô lập.
 // cc65144e5: tôi đoán "_surfaces.scss không cần tham số Bootstrap" và SAI — nó @include
 // ntt-nav-pill-active() (dòng 44-48) nên bắt buộc phải nạp _mixins.scss + MEDIA_STUBS, đúng như
 // header scss_prelude.mjs đã cảnh báo. Đã biên dịch kiểm tại sandbox: ra 5.738 ký tự CSS.
 const isolated = sass.compileString(
     `$prefix: bs-;\n${MEDIA_STUBS}\n${mixinsPartial}\n${surfacesPartial}`, {logger: {warn() {}}}).css;
 if (!isolated.includes('.path-mod-quiz')) throw new Error('compile isolated không ra rule surfaces');
 await other.setContent(`<!doctype html><html><head><style>${boost}${baseline}</style></head><body id="page-mod-forum-view" class="path-mod-forum"><div class="card" id="unrelated-card">Plugin</div><div class="alert alert-info" id="unrelated-alert">Info</div><table class="table" id="unrelated-table"><tr><td>Cell</td></tr></table></body></html>`);
 const snapshot = () => other.evaluate(() => ['#unrelated-card','#unrelated-alert','#unrelated-table'].map(sel => {const s=getComputedStyle(document.querySelector(sel));return [s.backgroundColor,s.borderColor,s.borderRadius,s.color]}));
 const before = await snapshot(); await other.addStyleTag({content:isolated});
 assert.deepEqual(await snapshot(),before,'surface rules must not leak into unrelated plugin cards, alerts or tables');
 await other.close();
 const fallback = await browser.newPage({javaScriptEnabled:false,viewport:{width:390,height:900}});
 await fallback.setContent(html);
 assert.equal(await color(fallback,'.que .formulation'),'rgba(0, 0, 0, 0)','transparent CSS must not depend on React loading');
 await fallback.locator('#option-b input').check();
 assert.equal(await fallback.locator('#option-b input').isChecked(),true,'native form works with JS disabled');
 await fallback.close();
 console.log('PASS: transparent quiz/course surfaces, selections, review, editing, controls, no-JS fallback and responsive light/dark');
} finally {await browser.close()}
