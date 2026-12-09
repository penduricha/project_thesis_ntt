// Synthetic browser regression using Moodle's Boost CSS and the actual NTT quiz SCSS.
// Set PLAYWRIGHT_MODULE, CHROMIUM_PATH, SASS_MODULE and PNGJS_MODULE to installed module paths.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {MEDIA_STUBS} from './scss_prelude.mjs';

for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'SASS_MODULE', 'PNGJS_MODULE']) {
    if (!process.env[key]) throw new Error(`Set ${key} to run this test`);
}
const require = createRequire(import.meta.url);
const sass = require(process.env.SASS_MODULE);
const {PNG} = require(process.env.PNGJS_MODULE);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const base = 'php_moodle_503/moodle-latest-503/moodle/public/theme';
const boost = await readFile(`${base}/boost/style/moodle.css`, 'utf8');
const quizScss = await readFile(`${base}/ntt/scss/ntt/_quiz.scss`, 'utf8');
const quizCss = sass.compileString(`$prefix: bs-; $border-radius-sm: 6px; $ntt-radius: 8px; $ntt-radius-card: 12px;\n${MEDIA_STUBS}\n${quizScss}`, {logger: {warn() {}}}).css;
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox']});
const sample = (buffer, x, y) => {
    const image = PNG.sync.read(buffer);
    const offset = (image.width * y + x) * 4;
    return Array.from(image.data.subarray(offset, offset + 3));
};
const fixture = (quiz, dark, drawer) => `<!doctype html><html ${dark ? 'data-bs-theme="dark"' : ''}><head>
<style>${boost}</style><style>
  html {background-color: #fff}
  :root {--bs-body-bg: #f8faff; --bs-white: #fff}
  html[data-bs-theme="dark"] {--bs-body-bg: #1d2125; --bs-white: #252a30}
  #page.drawers {background-color: var(--bs-body-bg)}
  #page.drawers > .main-inner {background-color: var(--bs-white)}
  .drawer.drawer-left, .drawer.drawer-right {background-color: var(--bs-white)}
</style></head><body class="${quiz ? 'path-mod-quiz' : 'path-course-view'} pagelayout-incourse limitedwidth uses-drawers">
<div id="page-wrapper"><div class="drawer drawer-left ${drawer ? 'show' : ''}" id="left"><div class="drawerheader">Course index</div></div>
<div class="drawer drawer-right ${drawer === 'both' ? 'show' : ''}" id="right">Blocks</div>
<div id="page" class="drawers ${drawer ? 'show-drawer-left' : ''} ${drawer === 'both' ? 'show-drawer-right' : ''}">
<div class="main-inner"><button id="control" onclick="window.clicked = true">Quiz control</button><div style="height:3000px">Long quiz</div></div>
</div></div></body></html>`;
try {
    const page = await browser.newPage({viewport: {width: 1560, height: 800}, deviceScaleFactor: 1});
    for (const [dark, drawer] of [[false, true], [true, true], [false, 'both']]) {
        await page.setContent(fixture(true, dark, drawer));
        await page.evaluate(() => window.scrollTo(0, 400));
        await page.waitForTimeout(250); // Boost's drawer transition settles.
        const before = await page.screenshot();
        assert.deepEqual(sample(before, 20, 700), [255, 255, 255], 'fixture must reproduce the white canvas gap');
        const geometry = await page.locator('#left').boundingBox();
        await page.addStyleTag({content: quizCss});
        const after = await page.screenshot();
        assert.deepEqual(sample(after, 20, 700), dark ? [29, 33, 37] : [248, 250, 255]);
        assert.deepEqual(await page.locator('#left').boundingBox(), geometry, 'fix must not change drawer geometry');
        assert.equal(await page.locator('#left').isVisible(), true);
    }
    // The style must not affect other Moodle pages or mobile drawer layout.
    await page.setContent(fixture(false, false, true));
    await page.addStyleTag({content: quizCss});
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'rgb(255, 255, 255)');
    await page.setViewportSize({width: 390, height: 800});
    await page.setContent(fixture(true, false, true));
    await page.waitForTimeout(250);
    const mobileDrawer = await page.locator('#left').boundingBox();
    await page.addStyleTag({content: quizCss});
    assert.deepEqual(await page.locator('#left').boundingBox(), mobileDrawer);
    assert.equal(await page.locator('#left').isVisible(), true);
    // Closed drawer and normal quiz controls remain functional.
    await page.setContent(fixture(true, false, false));
    await page.addStyleTag({content: quizCss});
    assert.equal(await page.locator('#left').isVisible(), false);
    await page.locator('#control').click();
    assert.equal(await page.evaluate(() => window.clicked), true);
    console.log('PASS: quiz background gap, light/dark, both drawers, mobile, closed drawer and unaffected non-quiz pages');
} finally {
    await browser.close();
}
