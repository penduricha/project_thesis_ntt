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
<div id="page" class="drawers"><div class="main-inner"><div class="secondary-navigation"><nav class="navigation secondarynav-tabbar"><a class="mds-nav-pill active" href="#course">Course</a><a class="mds-nav-pill mds-nav-pill--selected" href="#more"><span class="mds-nav-pill__indicator"></span>More</a></nav></div><div id="region-main"><div role="main">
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
    const geometry=await page.evaluate(()=>{
        const nav=document.querySelector('.secondary-navigation .navigation').getBoundingClientRect();
        const content=document.querySelector('.reportbuilder-wrapper').getBoundingClientRect();
        return {left:nav.left-content.left,right:nav.right-content.right};
    });
    assert.ok(Math.abs(geometry.left)<1 && Math.abs(geometry.right)<1,`nav/content edges: ${JSON.stringify({width,dark,rtl,geometry})}`);
    // CI f6b09cb67: fixture mong pill đang chọn TRONG SUỐT + gạch chân 2px — đúng là thiết kế cũ.
    // _mixins.scss hiện định nghĩa ntt-nav-pill-active(): nền --ntt-primary-soft, border:none (chỉ đổi
    // border-color nên không vẽ), bo góc $ntt-radius, chữ 600, và chú thích ghi rõ "KHÔNG underline".
    // Kiểm lại theo hợp đồng mới, đọc màu từ token của trang.
    const soft = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--ntt-primary-soft)';
        document.body.append(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
    });
    assert.match(soft, /^rgb\(\d+, \d+, \d+\)$/, `--ntt-primary-soft phải ra màu, thấy ${soft}`);
    for(const sel of ['.mds-nav-pill.active','.mds-nav-pill--selected']) {
        const style=await page.locator(sel).evaluate(el=>{const s=getComputedStyle(el);return {bg:s.backgroundColor,radius:s.borderTopLeftRadius,border:s.borderBottomWidth,weight:s.fontWeight,indicator:el.querySelector('.mds-nav-pill__indicator') && getComputedStyle(el.querySelector('.mds-nav-pill__indicator')).display}});
        assert.equal(style.bg, soft, `${sel}: tab đang chọn phải là nền pill --ntt-primary-soft ${soft}, thấy ${style.bg}`);
        assert.equal(style.border, '0px', `${sel}: thiết kế mới bỏ hẳn gạch chân dưới`);
        assert.equal(style.weight, '600', `${sel}: tab đang chọn chữ 600`);
        assert.notEqual(style.radius, '0px', `${sel}: pill phải bo góc, không vuông`);
        if(style.indicator) assert.equal(style.indicator,'none', `${sel}: dấu chấm 4px của Boost phải bị ẩn`);
    }
    assert.match(await color('.mds-nav-pill:not(.active):not(.mds-nav-pill--selected)'), transparent,
        'tab CHƯA chọn vẫn trong suốt');
    await page.locator('#new').click(); assert.equal(await page.evaluate(()=>window.clicked),2);
    await page.evaluate(()=>document.body.id='page-user-preferences');
    assert.match(await color('#region-main'),transparent);assert.match(await color('#pref-card'),transparent);
    assert.notEqual(await page.locator('#pref-card').evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
    await page.locator('#pref-link').click();assert.match(page.url(),/#edit$/);
    await page.close();
 }
 console.log('PASS: course header alignment, grader, report builder and preferences surfaces; semantic and native controls');
} finally {await browser.close();}
