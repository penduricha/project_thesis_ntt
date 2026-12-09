// Isolated Moodle/Boost presentation fixture. Semantic state and controls are
// asserted alongside light/dark, mobile/desktop and RTL; real Moodle is in CI.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {MEDIA_STUBS} from './scss_prelude.mjs';
import {readFile} from 'node:fs/promises';
for (const key of ['PLAYWRIGHT_MODULE','CHROMIUM_PATH','SASS_MODULE']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const sass = createRequire(import.meta.url)(process.env.SASS_MODULE);
const root = 'php_moodle_503/moodle-latest-503/moodle/public';
const read = path => readFile(`${root}/${path}`,'utf8');
const [boost, original, grader, pages] = await Promise.all([
    read('theme/boost/style/moodle.css'),read('grade/report/grader/styles.css'),
    read('theme/ntt/scss/ntt/_grader.scss'),read('theme/ntt/scss/ntt/_report-pages.scss'),
]);
const mixins=await readFile(`${root}/theme/ntt/scss/ntt/_mixins.scss`, 'utf8');
const css=sass.compileString(`$prefix:bs-;\n${MEDIA_STUBS}\n${mixins}\n${grader}\n${pages}`, {logger: {warn() {}}}).css;
const html=`<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>${boost}</style><style>${original}</style><style>
:root{--ntt-border:#ccd3dd;--ntt-border-strong:#888;--ntt-panel-surface:#fff;--ntt-text:#222;--ntt-text-muted:#555;--ntt-primary:#00549f;--ntt-on-primary-soft:#00549f}
[data-bs-theme=dark]{--ntt-panel-surface:#212529;--ntt-text:#fff;--ntt-border:#888;--ntt-border-strong:#aaa;--ntt-on-primary-soft:#afdbff}
${css}</style></head><body id="page-course-view-topics"><header id="page-header" class="header-maxwidth"><div class="page-header-headings"><h1>Course</h1></div></header>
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
    assert.notEqual(await color('.heading th:first-child'), 'rgba(0, 0, 0, 0)','sticky header remains opaque');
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
    for(const sel of ['.mds-nav-pill.active','.mds-nav-pill--selected']) {
        const style=await page.locator(sel).evaluate(el=>{const s=getComputedStyle(el);return {bg:s.backgroundColor,radius:s.borderBottomLeftRadius,border:s.borderBottomWidth,indicator:el.querySelector('.mds-nav-pill__indicator') && getComputedStyle(el.querySelector('.mds-nav-pill__indicator')).display}});
        assert.match(style.bg,transparent);assert.equal(style.radius,'0px');assert.equal(style.border,'2px');
        if(style.indicator) assert.equal(style.indicator,'none');
    }
    await page.locator('#new').click(); assert.equal(await page.evaluate(()=>window.clicked),2);
    await page.evaluate(()=>document.body.id='page-user-preferences');
    assert.match(await color('#region-main'),transparent);assert.match(await color('#pref-card'),transparent);
    assert.notEqual(await page.locator('#pref-card').evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
    await page.locator('#pref-link').click();assert.match(page.url(),/#edit$/);
    await page.close();
 }
 console.log('PASS: course header alignment, grader, report builder and preferences surfaces; semantic and native controls');
} finally {await browser.close();}
