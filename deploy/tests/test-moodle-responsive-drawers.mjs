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
// HÌNH HỌC DRAWER NẰM Ở _layout-shell.scss (từ commit e09952d67), không còn trong _drawers.scss.
// Trước đây fixture chỉ nạp _drawers.scss nên kiểm một bộ CSS mà theme thật không còn phát ra:
// không có left/right của drawer, không có lề trang -> mọi con số đo được đều vô nghĩa.
const scss = await readFile(`${base}/ntt/scss/ntt/_drawers.scss`, 'utf8');
const shellScss = await readFile(`${base}/ntt/scss/ntt/_layout-shell.scss`, 'utf8');
const preScss = await readFile(`${base}/ntt/scss/pre.scss`, 'utf8');
// Đọc biến từ pre.scss thay vì viết lại số trong test: theme đổi 315 -> 345 thì fixture phải đổi theo.
const scssVar = (name, fallback = null) => {
    const match = new RegExp(`\\$${name}:\\s*([^;]+)!default`).exec(preScss);
    if (!match) {
        if (fallback === null) throw new Error(`pre.scss không khai báo $${name}`);
        return fallback;
    }
    return match[1].trim();
};
const DRAWER_RIGHT = scssVar('drawer-right-width');
const NAVBAR_HEIGHT = scssVar('navbar-height');
// $drawer-left-width KHÔNG có trong pre.scss: bản compiled của Boost (theme/boost/style/moodle.css)
// dùng 285px (`.show-drawer-left ... margin-left: 285px`), nên fixture lấy đúng giá trị đó.
const DRAWER_LEFT = scssVar('drawer-left-width', '285px');
const px = (value) => parseFloat(value);
const css = sass.compileString(`$prefix: bs-; $ntt-radius: 8px; $navbar-height: ${NAVBAR_HEIGHT};
$drawer-left-width: ${DRAWER_LEFT}; $drawer-right-width: ${DRAWER_RIGHT}; $zindex-sticky: 1020;
@mixin media-breakpoint-down($name) { @media (max-width: 991.98px) { @content; } }
// _layout-shell.scss bọc toàn bộ hình học trong media-breakpoint-up(lg): thiếu mixin này là sass lỗi.
@mixin media-breakpoint-up($name) { @media (min-width: 992px) { @content; } }
@mixin transition($value...) { transition: $value; }
${scss}
${shellScss}`).css;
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
    // Lề trang khi mở drawer đến từ class trên #page.drawers (`.show-drawer-left/.show-drawer-right`),
    // KHÔNG phải class body: bản CSS đã biên dịch của Boost có
    //   #page.drawers.show-drawer-right { margin-left: 0; margin-right: 315px }
    // còn `body.drawer-open-*` là cơ chế của layout không-uses-drawers — bật cả hai thì lề cộng dồn
    // (đo thật: 1184 -> 524, mất 660 = 315 + 345). Fixture giữ đúng một cơ chế, và không còn hằng số
    // tự đặt: ngưỡng suy từ chính phép đo ở trạng thái đóng.
    for (const width of [320, 390, 639, 640, 767, 768, 991, 992, 1023, 1024, 1279, 1280, 1440, 1920]) {
        // Chuẩn dưới = chính phép đo ở trạng thái đóng, không hằng số tự đặt: chrome của trang
        // (lề #page.drawers + padding .main-inner) khác nhau theo breakpoint.
        await page.setViewportSize({width, height: 800});
        await page.setContent(fixture(false, false, 'limitedwidth', false));
        const closed = await page.locator('.main-inner').boundingBox();
        assert(closed && closed.width > 0, `main phải nhìn thấy được ở ${width} (drawer đóng)`);
        for (const [left, right] of [[false, false], [true, false], [false, true], [true, true]]) {
            await page.setViewportSize({width, height: 800});
            await page.setContent(fixture(left, right, 'limitedwidth', false));
            const main = await page.locator('.main-inner').boundingBox();
            assert(main && main.width > 0, `main must remain visible at ${width}`);
            // Không bao giờ tràn ngang: mép trái >= 0 và mép phải <= viewport.
            assert(main.x >= -1 && main.x + main.width <= width + 1,
                `main tràn ngang ở ${width} (left=${left} right=${right}): x=${Math.round(main.x)} `
                + `right=${Math.round(main.x + main.width)} viewport=${width}`);
            if (width >= 1280) {
                const leftBox = await page.locator('#theme_boost-drawers-courseindex').boundingBox();
                const rightBox = await page.locator('#theme_boost-drawers-blocks').boundingBox();
                // Số đo thật từ CI (1280, drawer trái mở): main.x 48 -> 333, đúng +285px.
                // Vậy desktop của Boost 5.3 CHỪ CHỖ cho cả hai drawer (không phải overlay bên trái);
                // hợp đồng fixture kiểm là: mỗi drawer ăn đúng chiều rộng của nó, không hơn không kém,
                // và chiều rộng ấy phải lấy từ pre.scss — theme đổi 315 -> 345px mà lề vẫn 315px thì
                // 30px ngoài cùng đè lên nội dung (đúng bug đã sửa ở _layout-shell.scss).
                const reserved = (left ? px(DRAWER_LEFT) : 0) + (right ? px(DRAWER_RIGHT) : 0);
                if (left) {
                    assert(Math.abs(leftBox.x) < 1 && Math.abs(leftBox.width - px(DRAWER_LEFT)) < 1
                        && main.x >= leftBox.x + leftBox.width - 1,
                        `left drawer phải dính mép trái, rộng ${DRAWER_LEFT}, không che main ở ${width}: `
                        + `drawer=${JSON.stringify({x: Math.round(leftBox.x), w: Math.round(leftBox.width)})} `
                        + `main.x=${Math.round(main.x)}`);
                }
                if (right) {
                    assert(Math.abs(rightBox.x + rightBox.width - width) < 1
                        && Math.abs(rightBox.width - px(DRAWER_RIGHT)) < 1
                        && main.x + main.width <= rightBox.x + 1,
                        `right drawer phải dính mép phải, rộng ${DRAWER_RIGHT}, không che main ở ${width}: `
                        + `drawer=${JSON.stringify({x: Math.round(rightBox.x), w: Math.round(rightBox.width)})} `
                        + `main.right=${Math.round(main.x + main.width)}`);
                }
                assert(Math.abs(main.width - (closed.width - reserved)) <= 8,
                    `lề trang phải khớp đúng chiều rộng drawer đang mở ở ${width} `
                    + `(left=${left} right=${right}): closed=${Math.round(closed.width)} open=${Math.round(main.width)} `
                    + `mất=${Math.round(closed.width - main.width)} lẽ ra=${reserved} (${DRAWER_LEFT}/${DRAWER_RIGHT})`);
                assert(Math.abs(main.x - (closed.x + (left ? px(DRAWER_LEFT) : 0))) <= 8,
                    `mở drawer chỉ được đẩy nội dung đúng bằng lề của drawer trái ở ${width}: `
                    + `closed.x=${Math.round(closed.x)} open.x=${Math.round(main.x)} lẽ ra +${left ? px(DRAWER_LEFT) : 0}`);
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
        // Hai drawer phải CÙNG STYLE css (nền, viền bên trong, bo góc), đối xứng theo LTR:
        // trái = border-right, phải = border-left; không có border-top (giống nhau hoàn toàn).
        const comp = (el, p) => el.evaluate((e, prop) => getComputedStyle(e)[prop], p);
        const L = page.locator('#theme_boost-drawers-courseindex');
        const R = page.locator('#theme_boost-drawers-blocks');
        const lc = await comp(L, 'backgroundColor');
        const rc = await comp(R, 'backgroundColor');
        const expected = dark ? 'rgb(29, 33, 37)' : 'rgb(255, 255, 255)';
        assert.equal(lc, expected, `left drawer ${dark ? 'dark' : 'light'}`);
        assert.equal(rc, expected, `right drawer ${dark ? 'dark' : 'light'}`);
        assert.equal(lc, rc, 'hai drawer cùng nền panel');
        assert.equal(await comp(L, 'borderTopLeftRadius'), await comp(R, 'borderTopLeftRadius'), 'hai drawer cùng bo góc');
        assert.equal(await comp(L, 'borderRightWidth'), await comp(R, 'borderLeftWidth'), 'viền bên trong đối xứng');
        assert.equal(await comp(L, 'borderRightWidth'), '1px', 'left drawer viền bên trong 1px');
        assert.equal(await comp(L, 'borderTopWidth'), '0px', 'left drawer không có border-top');
        assert.equal(await comp(R, 'borderTopWidth'), '0px', 'right drawer không có border-top');
        if (dark) assert.notEqual(lc, 'rgb(255, 255, 255)', 'dark drawer không trắng');
        await page.locator('#close-left').click(); await page.locator('#close-right').click();
    }
    for (const dark of [false, true]) {
        await page.setContent(fixture(false, true, 'pagelayout-mydashboard', dark));
        const panel = await page.locator('.main-inner').evaluate(el => getComputedStyle(el).backgroundColor);
        assert.equal(await page.locator('#region-main').evaluate(el => getComputedStyle(el).backgroundColor), panel, 'dashboard canvas matches panel');
    }
    console.log('PASS: synthetic responsive drawers at 320–1920px, all states, edge placement, clickable controls, light/dark');
} finally { await browser.close(); }
