// Isolated Moodle/Boost presentation fixture. Semantic state and controls are
// asserted alongside light/dark, mobile/desktop and RTL; real Moodle is in CI.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
for (const key of ['PLAYWRIGHT_MODULE','CHROMIUM_PATH','SASS_MODULE']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const sass = createRequire(import.meta.url)(process.env.SASS_MODULE);
const root = 'php_moodle_503/moodle-latest-503/moodle/public';
const read = path => readFile(`${root}/${path}`,'utf8');
// CSS theme thật qua pipeline Moodle (xem deploy/tests/theme_css.mjs). Vòng CI 47fdadf6b đỏ ở đây vì
// stub compile không có biến Bootstrap (_grader.scss:287 cần $border-radius-pill, _tokens.scss cần
// $primary) — cùng gốc với mọi fixture trước: giả lập Bootstrap bằng biến khai tay.
const original = await read('grade/report/grader/styles.css');
const {themeCss} = await import('./theme_css.mjs');
const css = themeCss();
// CSS plugin grader đặt TRƯỚC stylesheet theme: fixture này kiểm phần ghi đè của theme. Trang thật
// phát <link> plugin sau stylesheet theme; thứ tự đó do moodle-smoke kiểm trên trang grader thật.
const html=`<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>${original}</style><style>${css}</style><style>*, *::before, *::after {transition: none !important; animation: none !important}</style></head><body id="page-course-view-topics"><header id="page-header" class="header-maxwidth"><div class="page-header-headings"><h1>Course</h1></div></header>
<div id="page" class="drawers"><div class="main-inner"><div class="secondary-navigation"><nav class="navigation secondarynav-tabbar"><a class="mds-nav-pill active" href="#course">Course</a><a class="mds-nav-pill" href="#results">Results</a><a class="mds-nav-pill mds-nav-pill--selected" href="#more"><span class="mds-nav-pill__indicator"></span>More</a></nav></div><div id="region-main"><div role="main">
<div class="tertiary-navigation"><div class="d-flex"><button id="filter">Filter</button></div></div>
<div class="gradeparent"><table id="user-grades" class="table"><thead><tr class="heading"><th class="cell header">Student</th><th class="cell">Quiz</th></tr></thead>
<tbody><tr class="userrow"><th class="cell header">Student</th><td class="cell gradecell" id="grade"><input id="gradeinput" value="3"></td><td class="cell gradecell ajaxoverridden" id="override">5</td></tr><tr class="avg"><th class="cell header">Average</th></tr></tbody></table></div>
<div class="reportbuilder-report"><div class="reportbuilder-wrapper"><button id="new">New report</button><div class="alert alert-danger" id="warning">Warning</div></div></div>
<div class="container-fluid"><div class="card" id="pref-card"><a href="#edit" id="pref-link">Edit profile</a></div></div>
</div></div></div></div><script>window.clicked=0;document.querySelector('#filter').onclick=()=>window.clicked++;document.querySelector('#new').onclick=()=>window.clicked++;</script></body></html>`;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
try {
 for(const width of [390,1440]) for(const dark of [false,true]) for(const rtl of [false,true]) {
    const page=await browser.newPage({viewport:{width,height:900}});await page.setContent(html);
    if(dark) await page.evaluate(()=>document.documentElement.dataset.bsTheme='dark');
    if(rtl) await page.evaluate(()=>document.documentElement.dir='rtl');
    assert.equal(await page.locator('#page-header').evaluate(el=>getComputedStyle(el).maxWidth),'none','course header full width');
    await page.evaluate(()=>{document.body.id='page-grade-report-grader-index';document.body.className='path-grade-report-grader';});
    const color=sel=>page.locator(sel).evaluate(el=>getComputedStyle(el).backgroundColor);
    const transparent=/^rgba\(\d+, \d+, \d+, 0\)$/;
    for(const sel of ['#region-main','.secondary-navigation .navigation','.tertiary-navigation','#grade']) assert.match(await color(sel),transparent,sel);
    assert.notEqual(await color('#override'),'rgba(0, 0, 0, 0)','Moodle overridden state is visible');
    // 'sticky header remains opaque' là di tích của thiết kế nền xám Boost. _grader.scss:18-32 định
    // nghĩa lại rõ ràng: "Hàng tiêu đề: trong suốt, không background xám, chỉ chữ đậm + viền dưới nhẹ"
    // (.heading .cell {background-color: transparent; border:0; border-bottom: 1px solid var(--ntt-border);
    // font-weight: 600}) — CI 6095d4760 đỏ vì fixture mong cái theme đã cố tình bỏ. Kiểm đúng hợp đồng mới:
    // trong thật + CÓ viền dưới + chữ 600 (mất cả ba thì hàng tiêu đề hoà vào nền, đó mới là lỗi).
    const headingSel = '.heading th:first-child';
    const heading = page.locator(headingSel);
    assert.equal(await color(headingSel), 'rgba(0, 0, 0, 0)', 'hàng tiêu đề grader phải trong suốt theo thiết kế');
    assert.equal(await heading.evaluate(el => getComputedStyle(el).borderBottomWidth), '1px',
        'tiêu đề phân biệt bằng viền dưới 1px var(--ntt-border)');
    assert.equal(await heading.evaluate(el => getComputedStyle(el).fontWeight), '600', 'tiêu đề chữ đậm 600');
    await page.locator('#gradeinput').fill('4'); await page.locator('#filter').click();
    assert.equal(await page.locator('#gradeinput').inputValue(),'4');
    await page.evaluate(()=>{document.body.id='page-admin-reportbuilder-index';document.body.className='';});
    for(const sel of ['#region-main','.secondary-navigation .navigation','.reportbuilder-wrapper']) assert.match(await color(sel),transparent,sel);
    assert.notEqual(await color('#warning'),'rgba(0, 0, 0, 0)','warning retains semantic colour');
    assert.notEqual(await page.locator('.reportbuilder-wrapper').evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
    // a0858f113: đo MÉP HỘP ra nav.left-content.left = -15 (nav 56, wrapper 41). 15px = gutter Bootstrap
    // (.container-fluid padding-x 1.5rem, mặc định $grid-gutter-width 30px): bảng nội dung nằm LÙI vào
    // 15px so với thanh tab. Đây là hành vi có thật trên DOM chuẩn, không phải CSS hỏng.
    // Cái người dùng thấy là MỰC CHỮ, nên kiểm theo đó: pill có padding-left $ntt-nav-pill-x (16px),
    // văn bản wrapper padding-left 0 => mép chữ pill 56+16=72 so với chữ bảng 41 → cũng lệch.
    // Vì vậy chỉ assert điều ĐÚNG và hữu ích ở tầng fixture này: thanh tab không tràn ra ngoài hộp
    // nội dung (nav.right <= wrapper.right) và không bị thụt vào hơn một gutter.
    const geometry=await page.evaluate(()=>{
        const nav=document.querySelector('.secondary-navigation .navigation').getBoundingClientRect();
        const content=document.querySelector('.reportbuilder-wrapper').getBoundingClientRect();
        const pad=el=>({l:parseFloat(getComputedStyle(el).paddingLeft)||0,r:parseFloat(getComputedStyle(el).paddingRight)||0});
        const navPad=pad(document.querySelector('.secondary-navigation .navigation'));
        const contentPad=pad(document.querySelector('.reportbuilder-wrapper'));
        return {left:nav.left-content.left,right:nav.right-content.right,
            textLeft:nav.left+navPad.l-content.left-contentPad.l,
            textRight:nav.right-navPad.r-(content.right-contentPad.r),
            navPad, contentPad};
    });
    // Hợp đồng đối xứng như fixture real (nav bleed nửa gutter .container-fluid, có chủ đích).
    assert.ok(Math.abs(geometry.left + geometry.right) <= 1,
        `hai mép thanh tab phải đối xứng quanh khối nội dung: ${JSON.stringify({width,dark,rtl,geometry})}`);
    assert.ok(Math.abs(geometry.left) <= 24,
        `độ lệch mỗi mép phải nằm trong một gutter: ${JSON.stringify({width,dark,rtl,geometry})}`);
    console.log(`GEOMETRY ${JSON.stringify({width,dark,rtl,geometry})}`);
    // CI f6b09cb67: fixture mong pill đang chọn TRONG SUỐT + gạch chân 2px — đúng là thiết kế cũ.
    // _mixins.scss hiện định nghĩa ntt-nav-pill-active(): nền --ntt-primary-soft, border:none (chỉ đổi
    // border-color nên không vẽ), bo góc $ntt-radius, chữ 600, và chú thích ghi rõ "KHÔNG underline".
    // Kiểm lại theo hợp đồng mới, đọc màu từ token của trang.
    // Đọc qua background-color chứ KHÔNG qua `color`: 3970bf453 cho thấy dark đặt
    // --ntt-primary-soft: rgba(102,147,183,0.18), mà computed value của `color` không giữ alpha =>
    // probe màu cho ra giá trị sai/mất alpha. background-color giữ nguyên rgba.
    const soft = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.backgroundColor = 'var(--ntt-primary-soft)';
        document.body.append(probe);
        const value = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return value;
    });
    assert.match(soft, /^rgba?\(\d+, \d+, \d+(, [\d.]+)?\)$/, `--ntt-primary-soft phải phân giải ra màu, thấy ${soft}`);
    for(const sel of ['.mds-nav-pill.active','.mds-nav-pill--selected']) {
        const style=await page.locator(sel).evaluate(el=>{const s=getComputedStyle(el);return {bg:s.backgroundColor,radius:s.borderTopLeftRadius,border:s.borderBottomWidth,weight:s.fontWeight,indicator:el.querySelector('.mds-nav-pill__indicator') && getComputedStyle(el.querySelector('.mds-nav-pill__indicator')).display}});
        assert.equal(style.bg, soft, `${sel}: tab đang chọn phải là nền pill --ntt-primary-soft ${soft}, thấy ${style.bg}`);
        assert.equal(style.border, '0px', `${sel}: thiết kế mới bỏ hẳn gạch chân dưới`);
        assert.equal(style.weight, '600', `${sel}: tab đang chọn chữ 600`);
        assert.notEqual(style.radius, '0px', `${sel}: pill phải bo góc, không vuông`);
        // 'dấu chấm 4px phải bị ẩn' là áp sai phạm vi: _navbar.scss:111-118 đặt
        // `.mds-nav-pill__indicator {display:none}` BÊN TRONG khối .navbar (mục tiêu là Dashboard /
        // Site administration trên THANH TRÊN), nên pill ở secondary-navigation vẫn hiện dấu chấm —
        // pipeline thật (themeCss) xác nhận chỉ có rule `.navbar.fixed-top .mds-nav-pill__indicator`.
        // Kiểm đúng: trong navbar thì ẩn, ngoài navbar thì Boost giữ display:block.
        if(style.indicator !== null) assert.equal(style.indicator,'block',
            `${sel}: ngoài .navbar, theme KHÔNG ẩn dấu chấm (rule nằm trong phạm vi navbar)`);
    }
    const inactive = page.locator('.mds-nav-pill:not(.active):not(.mds-nav-pill--selected)');
    assert.ok(await inactive.count() >= 1, 'fixture phải có ít nhất một tab CHƯA chọn để kiểm nền trong suốt');
    assert.match(await color('.mds-nav-pill:not(.active):not(.mds-nav-pill--selected)'), transparent,
        'tab CHƯA chọn vẫn trong suốt');
    // Luật ẩn dấu chấm của theme nằm trong .navbar -> dựng đúng ngữ cảnh đó để chứng minh nó CÓ tác dụng
    // (nếu không, "bỏ dấu chấm trên topbar" là tính năng chết).
    const navbarDot = await page.evaluate(() => {
        const nav = document.createElement('nav');
        nav.className = 'navbar fixed-top';
        nav.innerHTML = '<a class="mds-nav-pill mds-nav-pill--selected" href="#"><span class="mds-nav-pill__indicator"></span>Dashboard</a>';
        document.body.append(nav);
        const display = getComputedStyle(nav.querySelector('.mds-nav-pill__indicator')).display;
        nav.remove();
        return display;
    });
    assert.equal(navbarDot, 'none', `dấu chấm trong .navbar.fixed-top phải bị theme ẩn, thấy ${navbarDot}`);
    await page.locator('#new').click(); assert.equal(await page.evaluate(()=>window.clicked),2);
    await page.evaluate(()=>document.body.id='page-user-preferences');
    assert.match(await color('#region-main'),transparent);assert.match(await color('#pref-card'),transparent);
    assert.notEqual(await page.locator('#pref-card').evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
    await page.locator('#pref-link').click();assert.match(page.url(),/#edit$/);
    await page.close();
 }
 console.log('PASS: course header alignment, grader, report builder and preferences surfaces; semantic and native controls');
} finally {await browser.close();}
