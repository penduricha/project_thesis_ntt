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
const measured = new Map();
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
            // Bảng số đo: khi đỏ, annotation phải cho thấy CẢ BỐN trạng thái của cùng độ rộng,
            // vì ba vòng CI trước báo hai giá trị khác nhau cho cùng một trạng thái — cần bằng
            // chứng đầy đủ để biết là CSS hay là phép đo không ổn định.
            measured.set(width, [...(measured.get(width) ?? []),
                `L${+left}R${+right}:x=${Math.round(main.x)},w=${Math.round(main.width)}`]);
            // Không bao giờ tràn ngang: mép trái >= 0 và mép phải <= viewport.
            assert(main.x >= -1 && main.x + main.width <= width + 1,
                `main tràn ngang ở ${width} (left=${left} right=${right}): x=${Math.round(main.x)} `
                + `right=${Math.round(main.x + main.width)} viewport=${width}`);
            if (width >= 1280) {
                const leftBox = await page.locator('#theme_boost-drawers-courseindex').boundingBox();
                const rightBox = await page.locator('#theme_boost-drawers-blocks').boundingBox();
                // Ba vòng CI liên tiếp đo ra ba số khác nhau, và cả ba đều ĐÚNG — vấn đề là selector:
                //   left mở một mình  -> main.x = 48   (không chừa chỗ: drawer TRƯỢT ĐÈ nội dung)
                //   right mở một mình -> main.width = closed.width - 345
                //   cả hai mở        -> main.x = 333 (= 48 + 285)
                // Vì Boost chỉ chừa lề trái ở `#page.drawers.show-drawer-left.show-drawer-right`
                // (bản đã biên dịch), còn rule `body.drawer-open-left #page.drawers` cần class trên
                // <body> mà layout uses-drawers không bật. Fixture encode đúng ba trạng thái đó,
                // thay vì một công thức trừ dần chung cho mọi tổ hợp như bản cũ.
                // Số đo deterministic của vòng CI gần nhất (1280): L0R0 x=48 w=1184 |
                // L1R0 x=333 w=899 -> drawer trái MỞ RA là trừ đúng 285px, không phải overlay.
                // Luật chung cho cả bốn trạng thái, và bảng số đo đi kèm mọi message để không thể
                // suy luận sai nữa.
                const leftShift = left ? px(DRAWER_LEFT) : 0;
                const reserved = leftShift + (right ? px(DRAWER_RIGHT) : 0);
                if (left) {
                    assert(Math.abs(leftBox.x) < 1 && Math.abs(leftBox.width - px(DRAWER_LEFT)) < 1
                        && main.x >= leftBox.x + leftBox.width - 1,
                        `left drawer phải dính mép trái và rộng ${DRAWER_LEFT} ở ${width} `
                        + `(right=${right}): drawer=${JSON.stringify({x: Math.round(leftBox.x), w: Math.round(leftBox.width)})} `
                        + `main.x=${Math.round(main.x)}`);
                }
                if (right) {
                    assert(Math.abs(rightBox.x + rightBox.width - width) < 1
                        && Math.abs(rightBox.width - px(DRAWER_RIGHT)) < 1
                        && main.x + main.width <= rightBox.x + 1,
                        `right drawer phải dính mép phải, rộng ${DRAWER_RIGHT} và không che main ở ${width}: `
                        + `drawer=${JSON.stringify({x: Math.round(rightBox.x), w: Math.round(rightBox.width)})} `
                        + `main.right=${Math.round(main.x + main.width)}`);
                }
                assert(Math.abs(main.x - (closed.x + leftShift)) <= 8,
                    `lề trái phải dịch đúng ${leftShift}px ở ${width} (left=${left} right=${right}): `
                    + `closed.x=${Math.round(closed.x)} open.x=${Math.round(main.x)} | ${measured.get(width).join(' ')}`);
                assert(Math.abs((closed.width - main.width) - reserved) <= 8,
                    `nội dung phải mất đúng ${reserved}px ở ${width} (left=${left} right=${right}): `
                    + `closed=${Math.round(closed.width)} open=${Math.round(main.width)} `
                    + `mất=${Math.round(closed.width - main.width)} drawer=${DRAWER_LEFT}/${DRAWER_RIGHT} `
                    + `| ${measured.get(width).join(' ')}`);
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
