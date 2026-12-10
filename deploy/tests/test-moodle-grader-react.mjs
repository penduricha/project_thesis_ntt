// Isolated browser fixture using real Boost CSS, NTT SCSS and Moodle's React loader.
// It does not replace an integration test with Moodle grader/permissions.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'SASS_MODULE']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const sass = createRequire(import.meta.url)(process.env.SASS_MODULE);
const root = resolve('php_moodle_503/moodle-latest-503/moodle');
const dev = process.env.MOODLE_JS_DEV === '1';
// CSS theme thật qua pipeline Moodle. Bốn vòng CI trước fixture này đỏ vì phải tự khai từng biến
// Bootstrap + tự đoán tập partial (_grader.scss cần _mixins.scss, rồi cần $primary của _tokens.scss).
// Nguồn gốc vấn đề: repo không chứa lib/bundles/bootstrap (chỉ có CSS đã biên dịch của Boost), nên
// mọi cách "chép tay" đều vỡ theo mỗi lần theme refactor. theme_css.mjs cài Bootstrap/FontAwesome từ
// npm và chạy đúng trật tự theme/ntt/lib.php:35-54.
const {themeCss} = await import('./theme_css.mjs');
const css = themeCss();
const files = {
    '/react.js': 'lib/bundles/react/react.js',
    '/jsx.js': dev ? 'lib/bundles/react/jsx-dev-runtime.js' : 'lib/bundles/react/jsx-runtime.js',
    '/react-dom.js': 'lib/bundles/react-dom/react-dom.js',
    '/client.js': dev ? 'lib/bundles/react-dom/client.development.js' : 'lib/bundles/react-dom/client.js',
    '/autoinit.js': 'public/lib/js/esm/build/react_autoinit.js',
    '/mount.js': 'public/lib/js/esm/build/mount.js',
    '/profiler.js': 'public/lib/js/esm/build/profiler.js',
    '/pending.js': 'public/lib/js/esm/build/pending.js',
    '/grader.js': `public/theme/ntt/js/esm/build/GraderDensity${dev ? '.dev' : ''}.js`,
};
const imports = {
    react: '/react.js', 'react/jsx-runtime': '/jsx.js', 'react/jsx-dev-runtime': '/jsx.js',
    'react-dom': '/react-dom.js', 'react-dom/client': '/client.js',
    '@moodle/lms/core/react_autoinit': '/autoinit.js', '@moodle/lms/core/mount': '/mount.js',
    '@moodle/lms/core/profiler': '/profiler.js', '@moodle/lms/core/pending': '/pending.js',
    '@moodle/lms/theme_ntt/GraderDensity': '/grader.js',
};
// Thứ tự style: CSS plugin gradereport_grader đặt TRƯỚC CSS theme để fixture tiếp tục kiểm phần
// ghi đè của theme. Trang thật Moodle phát <link> plugin SAU stylesheet của theme; đơn hàng đó do
// moodle-smoke kiểm trên trang grader thật (test-moodle-real-grader-files/grade-save), còn fixture
// này kiểm ý đồ ghi đè của _grader.scss.
const graderOriginal = await readFile(`${root}/public/grade/report/grader/styles.css`, 'utf8');
const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width">
<style>${graderOriginal}</style><style>${css}</style><style>.gradeparent {margin-top:100px}</style><script type="importmap">${JSON.stringify({imports})}</script>
<script>window.M={cfg:{jsrev:${dev ? -1 : 1}},util:{js_pending(){},js_complete(){}}};</script></head>
<body id="page-grade-report-grader-index" class="path-grade-report-grader">
<div class="gradeparent"><table class="table gradereport-grader-table" id="user-grades"><thead><tr class="heading"><th class="cell header" id="studentheader">Student</th><th class="cell">Quiz</th></tr></thead><tbody><tr class="userrow"><th class="cell header">Student</th><td class="cell gradecell ajaxoverridden"><input value="42"><button id="action">Action</button><span class="gradefail">Fail</span></td></tr></tbody></table></div>
<div class="ntt-grade-density-host" data-label="Compact rows" data-count-label="Students on this page"><div data-react-component="@moodle/lms/theme_ntt/GraderDensity" data-react-props="{}"></div></div>
<header id="page-header"><div class="page-header-image"><img class="userpicture" src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt="Avatar"><span class="userinitials">AU</span></div></header><img class="userpicture" id="file-icon" src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" style="width:72px" alt="File">
<script>window.originalCell=document.querySelector('.gradecell');window.clicked=0;document.querySelector('#action').onclick=()=>window.clicked++;</script>
<script type="module">import '@moodle/lms/core/react_autoinit';</script></body></html>`;
const server = createServer(async(req, res) => {
    if(req.url === '/') {res.writeHead(200,{'content-type':'text/html'});return res.end(html);}
    const file = files[req.url]; if(!file){res.writeHead(404);return res.end();}
    try {res.writeHead(200,{'content-type':'text/javascript'});res.end(await readFile(resolve(root,file)));} catch(e){res.destroy(e);}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
let browser;
try {
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
 for (const width of [390,1440]) for (const dark of [false,true]) {
    const page=await browser.newPage({viewport:{width,height:900}});
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    if(dark) await page.evaluate(()=>document.documentElement.dataset.bsTheme='dark');
    const btn=page.getByRole('button',{name:'Compact rows'}); await btn.waitFor();
    const count=page.locator('.ntt-grade-count'); assert.equal((await count.innerText()).trim(), 'Students on this page: 1');
    await page.evaluate(()=>document.querySelector('#user-grades tbody').insertAdjacentHTML('beforeend', '<tr class="userrow"><th class="cell header">Another student</th><td class="cell">-</td></tr>'));
    await page.waitForFunction(()=>document.querySelector('.ntt-grade-count strong')?.textContent==='2');
    const cell=page.locator('.gradecell'), height=await cell.evaluate(el=>getComputedStyle(el).paddingTop);
    const status=await cell.evaluate(el=>getComputedStyle(el).backgroundColor);
    await btn.click(); assert.equal(await btn.getAttribute('aria-pressed'),'true');
    assert.notEqual(await cell.evaluate(el=>getComputedStyle(el).paddingTop),height);
    assert.equal(await cell.evaluate(el=>getComputedStyle(el).backgroundColor),status,'status color unchanged');
    assert.equal(await cell.evaluate(el=>el===window.originalCell),true);
    await cell.locator('input').fill('55'); await page.locator('#action').click();
    assert.equal(await page.evaluate(()=>window.clicked),1);
    assert.equal(await cell.locator('input').inputValue(),'55');
    await btn.click(); assert.equal(await cell.evaluate(el=>getComputedStyle(el).paddingTop),height);
    await page.evaluate(()=>document.body.id='page-user-files');
    for(const sel of ['.page-header-image .userpicture','.page-header-image .userinitials']) { assert.equal(await page.locator(sel).evaluate(el=>getComputedStyle(el).width),'40px'); }
    assert.equal(await page.locator('#file-icon').evaluate(el=>getComputedStyle(el).width),'72px');
    await page.evaluate(()=>document.body.id='page-user-profile');
    assert.notEqual(await page.locator('.page-header-image .userinitials').evaluate(el=>getComputedStyle(el).width),'40px');
    await page.close();
 }
 console.log('PASS: grader React density, Moodle cell/status preservation and Private files avatar fixture');
} finally {if(browser) await browser.close(); await new Promise(done=>server.close(done));}
