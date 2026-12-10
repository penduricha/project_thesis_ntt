// Synthetic regression: Moodle Boost CSS and actual NTT SCSS, Moodle's React loader, mocked tree actions.
// This does not replace a browser test of a real Moodle course or its editing/drag-and-drop behavior.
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
// CSS thật của theme, biên dịch đúng pipeline Moodle (theme/ntt/lib.php:35-54).
// Bản cũ ghép theme/boost/style/moodle.css + _drawers.scss biên dịch với $drawer-right-width: 315px —
// tức fixture kiểm độ rộng 315px trong khi trang thật dùng 345px (pre.scss đặt TRƯỚC preset).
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
    '/drawer.js': `public/theme/ntt/js/esm/build/DrawerCurrent${dev ? '.dev' : ''}.js`,
};
const imports = {
    react: '/react.js', 'react/jsx-runtime': '/jsx.js', 'react/jsx-dev-runtime': '/jsx.js',
    'react-dom': '/react-dom.js', 'react-dom/client': '/client.js',
    '@moodle/lms/core/react_autoinit': '/autoinit.js', '@moodle/lms/core/mount': '/mount.js',
    '@moodle/lms/core/profiler': '/profiler.js', '@moodle/lms/core/pending': '/pending.js',
    '@moodle/lms/theme_ntt/DrawerCurrent': '/drawer.js',
};
// Một stylesheet duy nhất = CSS thật của theme. Ba dòng :root/[data-bs-theme] cũ là mấy biến khai
// tay để bù phần Bootstrap mà stub không có; với pipeline thật thì token do _tokens.scss sinh ra.
const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style><script type="importmap">${JSON.stringify({imports})}</script>
<script>window.M={cfg:{jsrev:${dev ? -1 : 1}},util:{js_pending(){},js_complete(){}}};</script></head>
<body class="uses-drawers"><div id="page-wrapper"><div id="theme_boost-drawers-courseindex" class="drawer drawer-left show">
<div class="drawerheader"><div class="drawerheadertop"><div class="drawerheading">TOEIC Learning</div><button id="close">Close</button></div>
<div id="courseindexdrawercontrols"><button id="all">Collapse all</button><div data-react-component="@moodle/lms/theme_ntt/DrawerCurrent" data-drawer-current-label="Đang xem"></div></div></div>
<div class="drawercontent"><div class="courseindex" role="tree"><div class="courseindex-section" role="treeitem" aria-expanded="true" tabindex="0" id="section">
<div class="courseindex-item courseindex-section-title" data-for="section_title">Luyện tập trắc nghiệm</div><ul role="group">
<li class="courseindex-item pageitem" role="treeitem" tabindex="0" id="item1"><a class="courseindex-link" data-for="cm_name" href="#one">Quiz Part 5</a></li>
<li class="courseindex-item active" role="treeitem" tabindex="0" id="item2"><a class="courseindex-link" data-for="cm_name" href="#two">Quiz word family TOEIC</a></li>
</ul></div></div></div></div></div>
<script>
window.actionCount=0;
document.querySelectorAll('.courseindex-item[role=treeitem]').forEach(el=>el.addEventListener('click',e=>{
 e.preventDefault();e.stopPropagation();window.actionCount++;
 document.querySelectorAll('.courseindex-item.pageitem').forEach(item=>item.classList.remove('pageitem'));el.classList.add('pageitem');
}));
document.querySelector('#section').addEventListener('click',e=>{if(e.target.closest('a'))return;window.actionCount++;
 const section=e.currentTarget;section.setAttribute('aria-expanded',section.getAttribute('aria-expanded')==='true'?'false':'true');});
</script><script type="module">import '@moodle/lms/core/react_autoinit';</script></body></html>`;
const server = createServer(async(req, res) => {
    if (req.url === '/favicon.ico') { res.writeHead(204); return res.end(); }
    if (req.url === '/') { res.writeHead(200, {'content-type': 'text/html; charset=utf-8'}); return res.end(html); }
    const file = files[req.url];
    if (!file) { res.writeHead(404); return res.end(); }
    try { res.writeHead(200, {'content-type': 'text/javascript'}); res.end(await readFile(resolve(root, file))); } catch (e) { res.destroy(e); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
let browser;
try {
    browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox']});
    for (const dark of [false, true]) {
        const page = await browser.newPage({viewport: {width: 390, height: 800}});
        await page.goto(`http://127.0.0.1:${server.address().port}/`);
        if (dark) await page.evaluate(() => document.documentElement.dataset.bsTheme = 'dark');
        const status = page.locator('.ntt-drawer-current');
        await status.getByText('Quiz Part 5').waitFor();
        assert.match(await status.innerText(), /Đang xem/);
        for (const selector of ['#item1', '#item2', '#section .courseindex-section-title']) {
            const item = page.locator(selector);
            assert.equal(await item.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
            await item.hover();
            assert.equal(await item.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
        }
        await page.locator('#item2').click();
        assert.equal(await page.evaluate(() => window.actionCount), 1, 'existing tree handler must still execute');
        await status.getByText('Quiz word family TOEIC').waitFor();
        const clicked = page.locator('#item2');
        assert.equal(await clicked.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
        assert.equal(await clicked.evaluate(el => getComputedStyle(el).borderInlineStartWidth), '0px',
            'current page has no decorative border');
        // Màu chữ của mục đang xem phải đúng token --ntt-on-primary-soft của trang ở chế độ đó.
        // Vòng CI này đỏ vì fixture mong 'rgb(166, 205, 240)' = #a6cdf0 — giá trị mình TỰ Khai trong
        // style inline cũ của fixture; từ khi nạp CSS thật, token tối là dark-readable($primary, $min:4.6)
        // = rgb(140, 174, 201) (_tokens.scss:60). Test phải đọc token, không đoán số.
        const onSoft = await page.evaluate(() => {
            const probe = document.createElement('span');
            probe.style.color = 'var(--ntt-on-primary-soft)';
            (document.querySelector('.ntt-drawer-current') ?? document.body).append(probe);
            const value = getComputedStyle(probe).color;
            probe.remove();
            return value;
        });
        assert.match(onSoft, /^rgb\(\d+, \d+, \d+\)$/, `--ntt-on-primary-soft phải phân giải ra màu, thấy ${onSoft}`);
        assert.equal(await clicked.locator('a').evaluate(el => getComputedStyle(el).color), onSoft,
            `chữ mục đang xem phải dùng --ntt-on-primary-soft=${onSoft} ở chế độ ${dark ? 'tối' : 'sáng'}`);
        if (!dark) assert.equal(onSoft, 'rgb(0, 75, 135)', `sáng: --ntt-on-primary-soft phải là $ntt-primary #004b87, thấy ${onSoft}`);
        assert.equal(await clicked.evaluate(el => getComputedStyle(el).fontWeight), '700');
        assert.notEqual(await clicked.locator('a').evaluate(el => getComputedStyle(el).color), 'rgb(255, 255, 255)');
        await page.locator('#section .courseindex-section-title').click();
        assert.equal(await page.locator('#section').getAttribute('aria-expanded'), 'false');
        assert.equal(await page.evaluate(() => window.actionCount), 2);
        // Keyboard focus remains visible. Force focus via Tab rather than mouse.
        await page.locator('#all').focus(); await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'section');
        const focus = await page.locator('#section').evaluate(el => ({visible: el.matches(':focus-visible'),
            outline: getComputedStyle(el).outlineStyle}));
        assert.equal(focus.visible, true); assert.notEqual(focus.outline, 'none');
        await page.evaluate(() => document.querySelector('#item2 [data-for=cm_name]').textContent = 'Renamed quiz');
        await status.getByText('Renamed quiz').waitFor();
        await page.evaluate(() => document.querySelector('#item2').classList.remove('pageitem'));
        await status.waitFor({state: 'detached'});
        await page.close();
    }
    const fallback = await browser.newPage({viewport: {width: 390, height: 800}});
    await fallback.route('**/drawer.js', route => route.abort());
    await fallback.goto(`http://127.0.0.1:${server.address().port}/`);
    await fallback.locator('#item2').click();
    assert.equal(await fallback.evaluate(() => window.actionCount), 1, 'drawer still works if React fails');
    assert.equal(await fallback.locator('#item2').evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
    await fallback.close();
    console.log(`PASS (${dev ? 'developer' : 'production'}): drawer React indicator, transparent click states, keyboard focus and fallback`);
} finally { if (browser) await browser.close(); await new Promise(done => server.close(done)); }
