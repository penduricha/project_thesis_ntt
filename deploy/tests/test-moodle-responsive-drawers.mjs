// Boost's precompiled CSS + actual NTT drawer SCSS, in a synthetic page; not an end-to-end Moodle test.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'SASS_MODULE']) if (!process.env[key]) throw new Error(`Set ${key}`);
const require = createRequire(import.meta.url);
const sass = require(process.env.SASS_MODULE);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const base = 'php_moodle_503/moodle-latest-503/moodle/public/theme';
const boost = await readFile(`${base}/boost/style/moodle.css`, 'utf8');
const scss = await readFile(`${base}/ntt/scss/ntt/_drawers.scss`, 'utf8');
const css = sass.compileString(`$prefix: bs-; $ntt-radius: 8px; $drawer-right-width: 315px;
@mixin media-breakpoint-down($name) { @media (max-width: 991.98px) { @content; } }
${scss}`).css;
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox']});
const fixture = (left, right, layout, dark) => `<!doctype html><html ${dark ? 'data-bs-theme="dark"' : ''}><head>
<style>${boost}</style><style>:root {--ntt-surface:#fff;--ntt-border:#ddd;--ntt-primary:#047;--ntt-panel-surface:var(--bs-white);}
[data-bs-theme="dark"] {--ntt-panel-surface:var(--bs-body-bg);}
*, *::before, *::after {transition:none !important;animation:none !important}</style><style>${css}</style></head>
<body class="uses-drawers ${layout}"><div id="page-wrapper">
<div id="theme_boost-drawers-courseindex" class="drawer drawer-left ${left ? 'show' : ''}"><div class="drawerheader"><button id="close-left">close</button></div><div class="drawercontent">Course index</div></div>
<div id="theme_boost-drawers-blocks" class="drawer drawer-right ${right ? 'show' : ''}"><div class="drawerheader"><button id="close-right">close</button></div><div class="drawercontent">Blocks</div></div>
<div id="page" class="drawers ${left ? 'show-drawer-left' : ''} ${right ? 'show-drawer-right' : ''}">
<div class="main-inner"><div class="drawer-toggles"><div class="drawer-toggler drawer-left-toggle"><button class="btn" id="open-left">Open left</button></div><div class="drawer-toggler drawer-right-toggle"><button class="btn" id="open-right">Open right</button></div></div>
<div id="region-main" role="main"><button id="main-action">Main</button><div style="height:1200px">Course content</div></div></div></div></div></body></html>`;
try {
    const page = await browser.newPage();
    for (const width of [320, 390, 639, 640, 767, 768, 991, 992, 1023, 1024, 1279, 1280, 1440, 1920]) {
        for (const [left, right] of [[false, false], [true, false], [false, true], [true, true]]) {
            await page.setViewportSize({width, height: 800});
            await page.setContent(fixture(left, right, 'limitedwidth', false));
            const main = await page.locator('.main-inner').boundingBox();
            assert(main && main.width > 0, `main must remain visible at ${width}`);
            if (width >= 1280) {
                const leftBox = await page.locator('#theme_boost-drawers-courseindex').boundingBox();
                const rightBox = await page.locator('#theme_boost-drawers-blocks').boundingBox();
                if (left) assert(Math.abs(leftBox.x) < 1 && main.x >= leftBox.x + leftBox.width,
                    `left drawer at edge and not covering main ${width}`);
                if (right) assert(Math.abs(rightBox.x + rightBox.width - width) < 1 && main.x + main.width <= rightBox.x,
                    `right drawer at edge and not covering main ${width}`);
                assert(main.width >= width - (left ? 285 : 0) - (right ? 315 : 0) - 70, `wide main at ${width}`);
                if (!left) await page.locator('#open-left').click();
                if (!right) await page.locator('#open-right').click();
                await page.locator('#main-action').click();
            }
        }
    }
    for (const dark of [false, true]) {
        await page.setViewportSize({width: 1440, height: 800});
        await page.setContent(fixture(true, true, 'pagelayout-standard', dark));
        const left = await page.locator('#theme_boost-drawers-courseindex').boundingBox();
        const right = await page.locator('#theme_boost-drawers-blocks').boundingBox();
        assert.equal(left.x, 0); assert.equal(right.x + right.width, 1440);
        const appearance = await page.locator('#theme_boost-drawers-blocks').evaluate(el => {
            const style = getComputedStyle(el);
            return {background: style.backgroundColor, border: style.borderTopWidth, borderStyle: style.borderTopStyle, radius: style.borderTopLeftRadius};
        });
        assert.equal(appearance.border, '1px');
        assert.equal(appearance.borderStyle, 'solid');
        assert.equal(appearance.radius, '12px');
        assert.equal(appearance.background, await page.locator('.main-inner').evaluate(el => getComputedStyle(el).backgroundColor), 'drawer matches main panel');
        if (dark) assert.notEqual(appearance.background, 'rgb(255, 255, 255)', 'dark drawer is not white');
        // Cả hai drawer phải cùng nền panel (trắng sáng, body-bg tối), không còn xám Boost.
        const leftColor = await page.locator('#theme_boost-drawers-courseindex').evaluate(el => getComputedStyle(el).backgroundColor);
        const rightColor = await page.locator('#theme_boost-drawers-blocks').evaluate(el => getComputedStyle(el).backgroundColor);
        const expected = dark ? 'rgb(29, 33, 37)' : 'rgb(255, 255, 255)';
        assert.equal(leftColor, expected, `left drawer ${dark ? 'dark' : 'light'}`);
        assert.equal(rightColor, expected, `right drawer ${dark ? 'dark' : 'light'}`);
        assert.equal(await page.locator('#theme_boost-drawers-courseindex').evaluate(el => getComputedStyle(el).borderRightWidth), '1px', 'left drawer border');
        assert.equal(await page.locator('#theme_boost-drawers-blocks').evaluate(el => getComputedStyle(el).borderLeftWidth), '1px', 'right drawer border');
        await page.locator('#close-left').click(); await page.locator('#close-right').click();
    }
    for (const dark of [false, true]) {
        await page.setContent(fixture(false, true, 'pagelayout-mydashboard', dark));
        const panel = await page.locator('.main-inner').evaluate(el => getComputedStyle(el).backgroundColor);
        assert.equal(await page.locator('#region-main').evaluate(el => getComputedStyle(el).backgroundColor), panel, 'dashboard canvas matches panel');
    }
    console.log('PASS: synthetic responsive drawers at 320–1920px, all states, edge placement, clickable controls, light/dark');
} finally { await browser.close(); }
