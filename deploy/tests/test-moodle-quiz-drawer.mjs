// Synthetic browser regression cho nền trang quiz + drawer: CSS pipeline thật của theme, DOM giả lập.
// Set PLAYWRIGHT_MODULE, CHROMIUM_PATH, SASS_MODULE and PNGJS_MODULE to installed module paths.
//
// Lý do viết lại (vòng CI 07d8f470f): fixture cũ ghép theme/boost/style/moodle.css với _quiz.scss biên
// dịch bằng biến khai tay, rồi mong pixel dark = [29,33,37] (= --bs-body-bg MẶC ĐỊNH của Boost).
// Red vì hai chuyện, đều không phải lỗi theme:
//   1) luật "vùng ngoài #page phải tô nền canvas" đã dời từ _quiz.scss sang _base.scss
//      (_quiz.scss:15-16 ghi rõ điều đó) — fixture không nạp _base.scss nên không còn gì sửa pixel;
//   2) theme NTT đặt dark body bg = #1b2a41, không phải #1d2125.
// Nay fixture nạp đúng CSS mà Moodle phát và mọi màu mong đợi đều đọc từ token của trang.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'SASS_MODULE', 'PNGJS_MODULE']) {
    if (!process.env[key]) throw new Error(`Set ${key} to run this test`);
}
const require = createRequire(import.meta.url);
const {PNG} = require(process.env.PNGJS_MODULE);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const {themeCss} = await import('./theme_css.mjs');
const css = themeCss();
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox']});
const sample = (buffer, x, y) => {
    const image = PNG.sync.read(buffer);
    const offset = (image.width * y + x) * 4;
    return Array.from(image.data.subarray(offset, offset + 3));
};
const rgbOf = (colour) => colour.match(/\d+/g).map(Number).slice(0, 3);
const fixture = (quiz, dark, drawer) => `<!doctype html><html ${dark ? 'data-bs-theme="dark"' : ''}><head>
<style>${css}</style>
//drawer trượt vào bằng transition -> boundingBox đo giữa chừng cho số khác nhau mỗi lần
//(CI bf98244f8: light x=194.5, dark x=22, cùng một DOM). Tắt transition/animation để phép đo deterministic,
//giống cách test-moodle-responsive-drawers.mjs làm.
<style>*, *::before, *::after {transition: none !important; animation: none !important}</style></head>
<body class="${quiz ? 'path-mod-quiz' : 'path-course-view'} pagelayout-incourse limitedwidth uses-drawers">
<div id="page-wrapper"><div class="drawer drawer-left ${drawer ? 'show' : ''}" id="left"><div class="drawerheader">Course index</div></div>
<div class="drawer drawer-right ${drawer === 'both' ? 'show' : ''}" id="right">Blocks</div>
<div id="page" class="drawers ${drawer ? 'show-drawer-left' : ''} ${drawer === 'both' ? 'show-drawer-right' : ''}">
<div class="main-inner"><button id="control" onclick="window.clicked = true">Quiz control</button><div style="height:3000px">Long quiz</div></div>
</div></div></body></html>`;
// Đọc giá trị token PHÂN GIẢI trên trang đang render — fixture không được biết trước màu.
const token = (page, name) => page.evaluate((variable) => {
    const probe = document.createElement('div');
    probe.style.color = `var(${variable})`;
    document.body.append(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
}, name);
try {
    const page = await browser.newPage({viewport: {width: 1560, height: 800}, deviceScaleFactor: 1});
    let drawerGeometry = null;
    for (const [dark, drawer] of [[false, true], [true, true], [false, 'both'], [true, 'both']]) {
        const mode = `${dark ? 'dark' : 'light'}/${drawer}`;
        await page.setContent(fixture(true, dark, drawer));
        await page.evaluate(() => window.scrollTo(0, 400));
        await page.waitForTimeout(250);
        const canvas = await token(page, '--ntt-canvas');
        const panel = await token(page, '--ntt-panel-surface');
        assert.match(canvas, /^rgb\(\d+, \d+, \d+\)$/, `--ntt-canvas phải phân giải ra màu (${mode}): ${canvas}`);
        // html VÀ body đều phải tô canvas: rule thật là `html:has(body.uses-drawers), body.uses-drawers`.
        for (const selector of ['html', 'body']) {
            const bg = await page.evaluate((sel) => getComputedStyle(document.querySelector(sel)).backgroundColor, selector);
            assert.equal(bg, canvas, `nền ${selector} phải là --ntt-canvas ${canvas} ở ${mode}, thấy ${bg}`);
        }
        // Luật tô nền không được ăn HÌNH HỌC drawer: chỉ so light vs dark trên cùng DOM. Không đòi
        // x=0 vì đây là bản rút gọn (thiếu #region-main/.drawercontent thật nên Boost không neo
        // position:fixed như trang thật) — hình học tuyệt đối do test-moodle-responsive-drawers.mjs kiểm.
        const geometry = await page.locator('#left').boundingBox();
        assert(geometry, `phải đo được drawer trái ở ${mode}`);
        assert(await page.locator('#left').isVisible(), `drawer phải hiển thị ở ${mode}`);
        if (drawerGeometry) {
            assert.deepEqual({x: Math.round(geometry.x), width: Math.round(geometry.width)},
                {x: Math.round(drawerGeometry.x), width: Math.round(drawerGeometry.width)},
                `hình học drawer phải giống nhau giữa light và dark: ${JSON.stringify({mode, geometry, drawerGeometry})}`);
        }
        drawerGeometry = geometry;
        // Nền khối nội dung vẫn là panel — đo TRƯỚC khi ẩn subtree bên dưới (boundingBox của phần tử
        // display:none là null nên thứ tự phép đo quan trọng).
        const inner = await page.evaluate((sel) => getComputedStyle(document.querySelector(sel)).backgroundColor, '.main-inner');
        assert.equal(inner, panel, `.main-inner phải dùng --ntt-panel-surface ${panel} ở ${mode}, thấy ${inner}`);
        // Bằng chứng pixel (đặt cuối vòng): hide drawer + #page thì dải trống phải ĐÚNG màu canvas.
        await page.addStyleTag({content: '.drawer, #page {display:none !important}'});
        const shot = await page.screenshot();
        assert.deepEqual(sample(shot, 20, 700), rgbOf(canvas),
            `vùng ngoài #page phải tô --ntt-canvas ${canvas} ở ${mode}, pixel=${JSON.stringify(sample(shot, 20, 700))}`);
        const canvasRgb = rgbOf(canvas).join(',');
        assert.notEqual(canvasRgb, '255,255,255', `canvas chế độ ${dark ? 'tối' : 'sáng'} không được trắng (${canvas})`);
        if (dark) assert.notEqual(canvasRgb, '29,33,37', `canvas tối phải là màu theme NTT, không phải mặc định Boost (${canvas})`);
    }
    // Trang KHÔNG phải quiz: chủ đích của _base.scss là tô canvas cho MỌI trang uses-drawers
    // (luật riêng cho quiz đã bị bỏ — xem _quiz.scss:15-16), nên expectation cũ "html vẫn trắng
    // #fff trên trang khác" là lỗi thời, không phải regression. Kiểm lại bằng chính token của trang đó.
    await page.setContent(fixture(false, true, true));
    await page.waitForTimeout(200);
    const canvasOther = await token(page, '--ntt-canvas');
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), canvasOther,
        `trang không-quiz cũng dùng chung canvas ${canvasOther} (thống nhất theo _base.scss)`);
    // Mobile: drawer vẫn overlay, không bị luật nền làm mất hình học; drawer đóng thì ẩn.
    await page.setViewportSize({width: 390, height: 800});
    await page.setContent(fixture(true, false, true));
    await page.waitForTimeout(250);
    assert.equal(await page.locator('#left').isVisible(), true, 'drawer mobile phải hiển thị');
    await page.setContent(fixture(true, false, false));
    assert.equal(await page.locator('#left').isVisible(), false, 'drawer đóng phải ẩn');
    await page.locator('#control').click();
    assert.equal(await page.evaluate(() => window.clicked), true, 'nút quiz còn bấm được');
    console.log('PASS: nền canvas quiz/drawer light+dark (đọc token thật), trang khác dùng chung canvas, mobile và drawer đóng');
} finally {
    await browser.close();
}
