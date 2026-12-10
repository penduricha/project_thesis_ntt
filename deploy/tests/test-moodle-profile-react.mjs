// Isolated browser fixture using real Boost CSS, NTT SCSS and Moodle's React loader.
// It does not replace an integration test with Moodle's profile/permissions.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {MEDIA_STUBS} from './scss_prelude.mjs';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'SASS_MODULE']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const sass = createRequire(import.meta.url)(process.env.SASS_MODULE);
const root = resolve('php_moodle_503/moodle-latest-503/moodle');
const dev = process.env.MOODLE_JS_DEV === '1';
const boost = await readFile(`${root}/public/theme/boost/style/moodle.css`, 'utf8');
const scss = await readFile(`${root}/public/theme/ntt/scss/ntt/_profile.scss`, 'utf8');
// _profile.scss dùng @include media-breakpoint-up(md) (thêm từ cc095c63 để mép khung thẳng hàng với
// khối bên dưới). Preamble cũ chỉ khai $prefix -> sass lỗi "Undefined mixin", đỏ cả job trên mọi
// nhánh. Dùng preamble chung ở scss_prelude.mjs: mô phỏng đúng mixin breakpoint/transition mà
// Bootstrap cung cấp khi Moodle biên dịch thật.
const css = sass.compileString(`$prefix: bs-;\n${MEDIA_STUBS}\n${scss}`, {logger: {warn() {}}}).css;
const files = {
    '/react.js': 'lib/bundles/react/react.js',
    '/jsx.js': dev ? 'lib/bundles/react/jsx-dev-runtime.js' : 'lib/bundles/react/jsx-runtime.js',
    '/react-dom.js': 'lib/bundles/react-dom/react-dom.js',
    '/client.js': dev ? 'lib/bundles/react-dom/client.development.js' : 'lib/bundles/react-dom/client.js',
    '/autoinit.js': 'public/lib/js/esm/build/react_autoinit.js',
    '/mount.js': 'public/lib/js/esm/build/mount.js',
    '/profiler.js': 'public/lib/js/esm/build/profiler.js',
    '/pending.js': 'public/lib/js/esm/build/pending.js',
    '/profile.js': `public/theme/ntt/js/esm/build/ProfileNavigation${dev ? '.dev' : ''}.js`,
};
const imports = {
    react: '/react.js', 'react/jsx-runtime': '/jsx.js', 'react/jsx-dev-runtime': '/jsx.js',
    'react-dom': '/react-dom.js', 'react-dom/client': '/client.js',
    '@moodle/lms/core/react_autoinit': '/autoinit.js', '@moodle/lms/core/mount': '/mount.js',
    '@moodle/lms/core/profiler': '/profiler.js', '@moodle/lms/core/pending': '/pending.js',
    '@moodle/lms/theme_ntt/ProfileNavigation': '/profile.js',
};
const props = JSON.stringify({title: 'Tổng quan hồ sơ', hint: 'Đi nhanh đến mục'});
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>${boost}</style><style id="ntt-fixture-style">
:root{--ntt-primary-soft:#e8f1fa;--ntt-on-primary-soft:#004b87;--ntt-border:#dce5f0;--ntt-panel-surface:#fff;}
[data-bs-theme=dark]{--ntt-primary-soft:#263b50;--ntt-on-primary-soft:#a6cdf0;--ntt-border:#53616e;--ntt-panel-surface:var(--bs-body-bg);}
body {padding:24px;background:var(--bs-tertiary-bg);} #page-header .userpicture{width:72px;height:72px;}
${css}</style><script type="importmap">${JSON.stringify({imports})}</script>
<script>window.M={cfg:{jsrev:${dev ? -1 : 1}},util:{js_pending(){},js_complete(){}}};</script></head>
<body id="page-user-profile"><header id="page-header"><div class="w-100"><div class="d-flex flex-wrap"><div class="ms-auto d-flex"><button id="reset">Reset page</button></div></div>
<div class="d-flex align-items-center"><div class="me-auto d-flex flex-column"><div><div class="page-context-header d-flex flex-wrap align-items-center mb-2"><div class="page-header-image"><img class="userpicture" src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt="User photo"></div><div class="page-header-headings"><h1>Admin User</h1></div><button id="message">Message</button></div></div></div><div class="header-actions-container ms-auto"></div></div><div class="header-extras-container ms-auto"></div></div></header>
<aside id="theme_boost-drawers-blocks" class="drawer-right"><section class="block block_navigation card" id="drawer-card">Navigation</section></aside>
<div id="region-main"><div class="userprofile"><div data-react-component="@moodle/lms/theme_ntt/ProfileNavigation" data-react-props='${props}'></div>
<div class="profile_tree">
<section class="node_category card d-inline-block w-100 mb-3" id="details"><div class="card-body"><h3 class="lead">User details</h3><ul><li class="editprofile"><span><a href="#edit" id="edit">Edit profile</a></span></li><li class="contentnode"><dl><dt>Email address</dt><dd>admin@example.invalid</dd></dl></li><li class="contentnode"><dl><dt>Timezone</dt><dd>Europe/London</dd></dl></li></ul></div></section>
<section class="node_category card d-inline-block w-100 mb-3" id="privacy"><div class="card-body"><h3 class="lead">Privacy and policies</h3><ul><li><span><a href="#privacy-link">Data retention summary</a></span></li></ul></div></section>
<section class="node_category card d-inline-block w-100 mb-3" id="course"><div class="card-body"><h3 class="lead">Course details</h3><ul><li class="contentnode"><dl><dt>Course profiles</dt><dd><a href="#course">Lập trình OOP</a></dd></dl></li></ul></div></section>
<section class="node_category card d-inline-block w-100 mb-3" id="reports"><div class="card-body"><h3 class="lead">Reports</h3><ul><li><span><a href="#report">Today's logs</a></span></li></ul></div></section>
<section class="node_category card d-inline-block w-100 mb-3" id="activity"><div class="card-body"><h3 class="lead">Login activity</h3><ul><li class="contentnode"><dl><dt>Last access to site</dt><dd>Today</dd></dl></li></ul></div></section>
</div></div></div><script>
window.originalDetails = document.querySelector('#details');window.clicked=0;window.lastJump='';
document.querySelector('#edit').addEventListener('click',()=>window.clicked++);
document.querySelector('#message').addEventListener('click',()=>window.clicked++);
document.querySelector('#reset').addEventListener('click',()=>window.clicked++);
Element.prototype.scrollIntoView=function(){window.lastJump=this.id};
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
    browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox', '--disable-dev-shm-usage']});
    for (const width of [390, 1440]) for (const dark of [false, true]) {
        const page = await browser.newPage({viewport: {width, height: 900}, reducedMotion: 'reduce'});
        await page.goto(`http://127.0.0.1:${server.address().port}/`);
        if (dark) await page.evaluate(() => document.documentElement.dataset.bsTheme = 'dark');
        const nav = page.locator('.ntt-profile-nav');
        await nav.getByRole('button', {name: 'User details'}).waitFor();
        assert.equal(await nav.getByRole('button').count(), 5);
        await nav.getByRole('button', {name: 'Reports'}).click();
        assert.equal(await page.evaluate(() => window.lastJump), 'reports');
        assert.equal(await nav.getByRole('button', {name: 'Reports'}).getAttribute('aria-current'), 'location');
        assert.equal(await page.evaluate(() => window.originalDetails === document.querySelector('#details')), true, 'Moodle DOM must not be replaced');
        await page.locator('#edit').click(); await page.locator('#message').click();
        assert.equal(await page.evaluate(() => window.clicked), 2, 'original handlers remain active');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no horizontal page overflow');
        assert.equal(await page.locator('.profile_tree').evaluate(el => getComputedStyle(el).columnCount), width < 768 ? '1' : '2');
        assert.notEqual(await page.locator('#details').evaluate(el => getComputedStyle(el).borderColor), 'rgba(0, 0, 0, 0)');
        const surface = await page.locator('#details').evaluate(el => getComputedStyle(el).backgroundColor);
        assert.equal(surface, 'rgba(0, 0, 0, 0)', 'profile cards are transparent');
        assert.equal(await nav.evaluate(el => getComputedStyle(el).backgroundColor), surface, 'profile cards and navigation share one surface');
        const navButton = nav.getByRole('button', {name: 'Reports'});
        assert.equal(await navButton.evaluate(el => getComputedStyle(el).backgroundColor), surface, 'React navigation is transparent');
        assert.notEqual(await navButton.evaluate(el => getComputedStyle(el).borderColor), 'rgba(0, 0, 0, 0)', 'React navigation uses a visible border');
        await navButton.focus();
        await page.keyboard.press('Tab');
        await page.keyboard.press('Shift+Tab');
        assert.equal(await navButton.evaluate(el => el.matches(':focus-visible')), true, 'keyboard focus returns to the React button');
        assert.notEqual(await navButton.evaluate(el => getComputedStyle(el).outlineStyle), 'none', 'keyboard focus remains visible');
        assert.equal(await page.locator('#region-main').evaluate(el => getComputedStyle(el).backgroundColor), surface, 'inner canvas has no tinted background');
        assert.equal(await page.locator('#page-header').evaluate(el => getComputedStyle(el).backgroundColor), surface, 'header shares the panel surface');
        assert.equal(await page.locator('#page-header').evaluate(el => getComputedStyle(el).backgroundImage), 'none', 'no tinted header gradient');
        const drawer = page.locator('#theme_boost-drawers-blocks');
        assert.equal(await page.locator('#drawer-card').evaluate(el => getComputedStyle(el).backgroundColor), surface, 'drawer card is transparent');
        const drawerBg = await drawer.evaluate(el => getComputedStyle(el).backgroundColor);
        if (width >= 992) assert.equal(drawerBg, surface, 'desktop drawer is transparent');
        else assert.notEqual(drawerBg, surface, 'mobile overlay needs an opaque background for readability');
        const header = await page.locator('#page-header').boundingBox();
        if (width >= 768) assert.ok(header.height <= 90, `desktop header should be compact, got ${header.height}`);
        const avatar = await page.locator('.page-header-image .userpicture').boundingBox();
        assert.equal(avatar.width, 56); assert.equal(avatar.height, 56);
        if (dark) assert.notEqual(await nav.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)', 'dark mode must not use a white panel');
        await page.evaluate(() => {
            const section = document.createElement('section'); section.className = 'node_category card';
            const body = document.createElement('div'); body.className = 'card-body';
            const heading = document.createElement('h3'); heading.textContent = '<img src=x onerror=alert(1)>';
            body.append(heading); section.append(body); document.querySelector('.profile_tree').append(section);
        });
        await nav.getByRole('button', {name: '<img src=x onerror=alert(1)>'}).waitFor();
        assert.equal(await nav.locator('img').count(), 0, 'heading must remain text, not HTML');
        if (process.env.PROFILE_SCREENSHOT && width === 1440 && !dark) await page.screenshot({path: process.env.PROFILE_SCREENSHOT, fullPage: true});
        await page.close();
    }
    // Keep real controls reachable and text uncut with long names and small screens.
    for (const width of [320, 390, 768, 1440]) {
        const page = await browser.newPage({viewport: {width, height: 900}});
        await page.goto(`http://127.0.0.1:${server.address().port}/`);
        await page.locator('.ntt-profile-nav button').first().waitFor();
        await page.locator('.page-header-headings h1').evaluate(el => el.textContent = 'Nguyễn VeryLongUnbrokenProfileNameThatNeedsToWrapForAccessibility');
        const [name, reset] = await Promise.all([page.locator('.page-header-headings h1').boundingBox(), page.locator('#reset').boundingBox()]);
        assert.ok(name && reset && (name.y + name.height <= reset.y || reset.y + reset.height <= name.y || name.x + name.width <= reset.x || reset.x + reset.width <= name.x), 'name and reset must not overlap');
        assert.equal(await page.locator('.page-header-headings h1').evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth), true, 'long name should wrap instead of being clipped');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'long header must not overflow page');
        await page.locator('#reset').click(); await page.locator('#message').click();
        assert.equal(await page.evaluate(() => window.clicked), 2, 'original header controls remain clickable');
        // Moodle uses initials when there is no profile image.
        await page.locator('.page-header-image').evaluate(el => el.innerHTML = '<span class="userinitials size-100">AU</span>');
        const initials = await page.locator('.page-header-image .userinitials').boundingBox();
        assert.equal(initials.width, 56); assert.equal(initials.height, 56);
        await page.close();
    }
    // Simulate Moodle falling back to Boost CSS while the React bundle is still loaded.
    const noThemeCss = await browser.newPage({viewport: {width: 1440, height: 900}});
    await noThemeCss.goto(`http://127.0.0.1:${server.address().port}/`);
    await noThemeCss.locator('.ntt-profile-nav button').first().waitFor();
    await noThemeCss.locator('#ntt-fixture-style').evaluate(el => el.remove());
    const svg = await noThemeCss.locator('.ntt-profile-nav svg').boundingBox();
    assert.ok(svg && svg.width <= 24 && svg.height <= 24, 'icon remains small without theme CSS');
    await noThemeCss.locator('#edit').click();
    assert.equal(await noThemeCss.evaluate(() => window.clicked), 1);
    await noThemeCss.close();
    const fallback = await browser.newPage({viewport: {width: 390, height: 800}});
    await fallback.route('**/profile.js', route => route.abort());
    await fallback.goto(`http://127.0.0.1:${server.address().port}/`);
    await fallback.locator('#edit').click();
    assert.equal(await fallback.evaluate(() => window.clicked), 1, 'core still works when React fails');
    assert.equal(await fallback.locator('.node_category').count(), 5);
    await fallback.close();
    console.log(`PASS (${dev ? 'developer' : 'production'}): profile React navigation, core DOM/handlers, mobile, dark, text escaping and fallback`);
} finally { if (browser) await browser.close(); await new Promise(done => server.close(done)); }
