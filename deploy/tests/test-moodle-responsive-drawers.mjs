// Theme CSS thật (biên dịch đúng pipeline Moodle) trong một trang giả lập; không phải E2E của Moodle.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'SASS_MODULE']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
// Trước đây fixture ghép `theme/boost/style/moodle.css` (CSS biên dịch của RIÊNG Boost, mặc định 315px)
// với vài partial NTT biên dịch bằng biến khai tay. Ghép đó đưa tới hai loại sai:
//   * thiếu rule vì chọn sai partial (_drawers.scss không còn hình học, nằm ở _layout-shell.scss);
//   * và NGUY HIỂM hơn: suy luận sai về theme thật. Chính nó làm mình kết luận 'Boost chừa 315px mà
//     drawer rộng 345px -> 30px che nội dung', trong khi pre.scss đặt $drawer-right-width: 345px TRƯỚC
//     preset nên Boost tự phát ra margin-right: 345px. Giờ fixture nạp nguyên pipeline thật.
const {themeCss} = await import('./theme_css.mjs');
const base = 'php_moodle_503/moodle-latest-503/moodle/public/theme';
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
// Một stylesheet duy nhất, đúng như trình duyệt nhận từ Moodle: không cộng dồn style tự chế,
// không cần khai $ntt-radius/$zindex-sticky bằng tay nữa.
const css = themeCss();
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox']});
const fixture = (left, right, layout, dark) => `<!doctype html><html ${dark ? 'data-bs-theme="dark"' : ''}><head>
<style>${css}</style><style>*, *::before, *::after {transition:none !important;animation:none !important}</style></head>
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
                // Luật chừa chỗ, đúng theo pipeline thật ở breakpoint lg:
                //   drawer TRÁI mở -> margin-left 285px  (kể cả khi drawer phải chưa mở)
                //   drawer PHẢI mở -> margin-right $drawer-right-width (đọc từ pre.scss: 345px)
                //   mở cả hai      -> 285 + 345
                // Trước đây đoạn này ghi 'trái chỉ chừa chỗ khi mở cả hai' vì đọc từ
                // theme/boost/style/moodle.css; dữ kiện đó sai như chú thích ở đầu file.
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
        // Nền panel phải lấy từ chính token của theme, không hằng số chép tay. Vòng CI này đỏ vì
        // fixture cũ mong 'rgb(29, 33, 37)' = --bs-body-bg MẶC ĐỊNH của Boost (#1d2125); theme NTT
        // đổi dark body bg về #1b2a41 ($mds-color-gray-900 trong pre.scss) nên con số cũ sai.
        const panelBg = await page.evaluate(() => {
            const probe = document.createElement('div');
            probe.style.color = 'var(--ntt-panel-surface)';
            document.body.append(probe);
            const value = getComputedStyle(probe).color;
            probe.remove();
            return value;
        });
        assert.match(panelBg, /^rgb\(\d+, \d+, \d+\)$/, `--ntt-panel-surface phải phân giải ra màu, thấy ${panelBg}`);
        assert.equal(lc, panelBg, `left drawer ${dark ? 'dark' : 'light'} phải dùng --ntt-panel-surface ${panelBg}, thấy ${lc}`);
        assert.equal(rc, panelBg, `right drawer ${dark ? 'dark' : 'light'} phải dùng --ntt-panel-surface ${panelBg}, thấy ${rc}`);
        if (!dark) assert.equal(panelBg, 'rgb(255, 255, 255)', `panel sáng phải trắng, thấy ${panelBg}`);
        if (dark) assert.notEqual(panelBg, 'rgb(255, 255, 255)', `panel tối không được trắng (${panelBg})`);
        assert.equal(lc, rc, 'hai drawer cùng nền panel');
        assert.equal(await comp(L, 'borderTopLeftRadius'), await comp(R, 'borderTopLeftRadius'), 'hai drawer cùng bo góc');
        assert.equal(await comp(L, 'borderRightWidth'), await comp(R, 'borderLeftWidth'), 'viền bên trong đối xứng');
        assert.equal(await comp(L, 'borderRightWidth'), '1px', 'left drawer viền bên trong 1px');
        assert.equal(await comp(L, 'borderTopWidth'), '0px', 'left drawer không có border-top');
        assert.equal(await comp(R, 'borderTopWidth'), '0px', 'right drawer không có border-top');
        // (kiểm dark/light đã ở đo --ntt-panel-surface ở trên)
        await page.locator('#close-left').click(); await page.locator('#close-right').click();
    }
    for (const dark of [false, true]) {
        await page.setContent(fixture(false, true, 'pagelayout-mydashboard', dark));
        const panel = await page.locator('.main-inner').evaluate(el => getComputedStyle(el).backgroundColor);
        assert.equal(await page.locator('#region-main').evaluate(el => getComputedStyle(el).backgroundColor), panel, 'dashboard canvas matches panel');
    }
    console.log('PASS: synthetic responsive drawers at 320–1920px, all states, edge placement, clickable controls, light/dark');
} finally { await browser.close(); }
