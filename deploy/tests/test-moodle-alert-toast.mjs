// Fixture cô lập cho thông báo flash của theme (commit 386bd2c5a): CSS pipeline thật + bundle
// AlertToast đã commit, chạy trong Chromium với DOM Moodle giả lập. Không thay thế E2E Moodle.
//
// Chứng minh được (và chỉ những thứ này):
//   * island mount, tạo #ntt-toast-stack trong <body>, giữ đúng thứ tự alert của Moodle;
//   * toast nằm góc trên bên phải, dưới thanh điều hướng;
//   * alert flash bị ẩn bằng .ntt-alert-toasted nhưng vẫn còn trong DOM;
//   * alert inline NGOÀI #user-notifications không bị đụng tới;
//   * alert flash căn mép đúng bằng thẻ bên dưới (fix "rộng hơn 15px mỗi bên");
//   * success có thanh đếm tự ẩn, danger không có; prefers-reduced-motion tắt thanh đếm;
//   * nút × và Escape gỡ cả toast lẫn alert gốc;
//   * alert chèn bằng JS sau khi trang load cũng được tiếp quản;
//   * không chạy JS thì alert tự hiện lại (fallback thuần CSS sau 2s) và không có toast.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const dry = process.env.NTT_FIXTURE_DRY === '1';
// Chế độ dry chỉ dựng HTML + kiểm bundle, không cần Chromium (sandbox không có browser).
for (const key of dry ? ['SASS_MODULE'] : ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'SASS_MODULE']) {
    if (!process.env[key]) throw new Error(`Set ${key}`);
}
const {chromium} = dry ? {} : await import(process.env.PLAYWRIGHT_MODULE);
const {themeCss} = await import('./theme_css.mjs');
const root = resolve('php_moodle_503/moodle-latest-503/moodle');
const css = themeCss();
const files = {
    '/react.js': 'lib/bundles/react/react.js',
    '/jsx.js': 'lib/bundles/react/jsx-runtime.js',
    '/react-dom.js': 'lib/bundles/react-dom/react-dom.js',
    '/client.js': 'lib/bundles/react-dom/client.js',
    '/autoinit.js': 'public/lib/js/esm/build/react_autoinit.js',
    '/mount.js': 'public/lib/js/esm/build/mount.js',
    '/profiler.js': 'public/lib/js/esm/build/profiler.js',
    '/pending.js': 'public/lib/js/esm/build/pending.js',
    '/alerttoast.js': 'public/theme/ntt/js/esm/build/AlertToast.js',
};
const imports = {
    react: '/react.js', 'react/jsx-runtime': '/jsx.js', 'react-dom': '/react-dom.js', 'react-dom/client': '/client.js',
    '@moodle/lms/core/react_autoinit': '/autoinit.js', '@moodle/lms/core/mount': '/mount.js',
    '@moodle/lms/core/profiler': '/profiler.js', '@moodle/lms/core/pending': '/pending.js',
    '@moodle/lms/theme_ntt/AlertToast': '/alerttoast.js',
};
// Tái hiện đúng output của templates/core/notification_base.mustache: alert + host .ntt-alert-host[hidden]
// chứa phần tử data-react-component mà {{#react}} sinh ra.
const pair = (text, kind) => `<div class="alert alert-${kind} alert-block fade in">${text}`
    + `<button type="button" class="btn-close" data-bs-dismiss="alert">`
    + `<span class="visually-hidden">Dismiss notification</span></button></div>`
    + `<div class="ntt-alert-host" hidden data-dismiss-label="Dismiss notification" data-region-label="Notifications">`
    + `<div data-react-component="@moodle/lms/theme_ntt/AlertToast"></div></div>`;
const pageHtml = (withScript) => `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1">
<script type="importmap">${JSON.stringify({imports})}</script>
<script>window.M={cfg:{jsrev:1},util:{js_pending(){},js_complete(){}}}</script>
<style>${css}</style></head>
<body class="path-my uses-drawers limitedwidth"><div id="page-wrapper"><div id="page"><div id="page-content"><div class="main-inner">
<div id="user-notifications">${pair('Bookmark deleted.', 'success')}${pair('Cannot read that file.', 'danger')}</div>
<div id="region-main" role="main">
<div class="card"><div class="card-body">Card bên dưới thông báo</div></div>
<div class="alert alert-info mt-3">Alert inline ngoài vùng flash</div>
</div></div></div></div></div>
${withScript ? `<script type="module">import '@moodle/lms/core/react_autoinit';</script>` : ''}</body></html>`;
const served = new Map();
const server = createServer(async (req, res) => {
    if (req.url === '/' || req.url === '/nojs') {
        res.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
        return res.end(pageHtml(req.url === '/'));
    }
    if (!files[req.url]) {served.set(req.url, 404); res.writeHead(404); return res.end();}
    try {
        const body = await readFile(resolve(root, files[req.url]));
        served.set(req.url, 200);
        res.writeHead(200, {'content-type': 'text/javascript'});
        res.end(body);
    } catch (e) {served.set(req.url, 500); res.destroy(e);}
});
// NTT_FIXTURE_DRY=1: dựng trang và kiểm các bundle tồn tại, không mở browser (dùng ở sandbox không có
// Chromium; CI không đặt biến này).
if (dry) {
    const missing = Object.entries(files).filter(([, path]) => !existsSync(resolve(root, path))).map(([k, p]) => k);
    console.log(`DRY: html=${pageHtml(true).length}/${pageHtml(false).length} bytes, bundle thiếu=${missing.length ? missing.join(',') : 'không'}`);
    if (missing.length) process.exit(1);
    process.exit(0);
}
await new Promise(done => server.listen(0, '127.0.0.1', done));
const url = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox']});
const problems = [];
try {
    const page = await browser.newPage({viewport: {width: 1280, height: 800}});
    const errors = [];
    page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
    // Bỏ qua 'Failed to load resource': CSS thật của theme trỏ tới ảnh/phông của Moodle
    // (pix/, font/) mà stub server này không phục vụ — 404 loại đó là sản phẩm của fixture, không phải
    // lỗi theme. Module JS thì kiểm tường minh bên dưới (mọi path phải 200).
    page.on('console', message => {
        if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(`console: ${message.text()}`);
    });
    await page.goto(`${url}/`, {waitUntil: 'load'});
    const toast = page.locator('.ntt-toast');
    await toast.first().waitFor({state: 'visible', timeout: 8000});
    const notLoaded = Object.keys(files).filter(path => served.get(path) !== 200);
    assert.deepEqual(notLoaded, [], `bundle React/island phải tải được hết, thiếu: ${notLoaded.join(', ')}`);
    await toast.first().waitFor({state: 'visible', timeout: 8000});
    const texts = async () => (await toast.allTextContents()).map(text => text.trim().replace(/\s+/g, ' '));
    assert.equal(await page.locator('#ntt-toast-stack').count(), 1, 'island phải tạo đúng một vùng chứa toast trong <body>');
    assert.equal(await toast.count(), 2, `cả hai flash phải thành toast :: ${(await texts()).join(' | ')}`);
    // Thứ tự phải kiểm bằng HÌNH ẢNH (y), không bằng DOM: mỗi island tự append portal của nó vào stack
    // theo thứ tự module chạy xong, còn thứ tự Moodle được giữ bằng CSS `order` (AlertToast.tsx:73
    // set item.order = index của alert, Toast render style={{order}}). Vòng CI 1545046c5 đỏ đúng chỗ
    // này: allTextContents() trả ['Cannot read that file.', 'Bookmark deleted.'] trong khi hai toast
    // xếp đúng thứ tự trên màn hình.
    const laid = [];
    for (const index of [0, 1]) {
        const box = await toast.nth(index).boundingBox();
        assert(box, `toast ${index} phải nhìn thấy được`);
        laid.push({index, y: Math.round(box.y), right: Math.round(box.x + box.width),
            text: (await toast.nth(index).innerText()).trim().replace(/\s+/g, ' '),
            role: await toast.nth(index).getAttribute('role')});
    }
    laid.sort((a, b) => a.y - b.y);
    assert.deepEqual(laid.map(item => item.text), ['Bookmark deleted.', 'Cannot read that file.'],
        `thứ tự hiển thị (theo y) phải đúng thứ tự Moodle in alert :: ${JSON.stringify(laid)}`);
    for (const item of laid) {
        assert(item.right >= 1280 - 40, `toast "${item.text}" phải sát mép phải: right=${item.right}/1280`);
        assert(item.y >= 55 && item.y < 300, `toast "${item.text}" phải ở góc trên, dưới thanh 60px: y=${item.y}`);
    }
    assert.equal(laid[0].role, 'status', `toast success phải role=status :: ${JSON.stringify(laid)}`);
    assert.equal(laid[1].role, 'alert', `toast danger phải role=alert :: ${JSON.stringify(laid)}`);
    const success = toast.filter({hasText: /Bookmark deleted/});
    const danger = toast.filter({hasText: /Cannot read that file/});
    assert.equal(await page.locator('#user-notifications > .alert.ntt-alert-toasted').count(), 2,
        'alert flash phải được đánh dấu .ntt-alert-toasted');
    assert.equal(await page.locator('#user-notifications > .alert:visible').count(), 0,
        'alert flash không còn hiển thị inline khi toast đã tiếp quản');
    assert.match((await page.locator('#user-notifications > .alert').allTextContents()).join('|'), /Bookmark deleted/,
        'nội dung alert gốc phải còn trong DOM (chỉ ẩn), không bị xoá');
    const inline = page.locator('#region-main .alert.alert-info');
    assert(await inline.isVisible(), 'alert inline ngoài #user-notifications phải vẫn hiển thị bình thường');
    assert(! (await texts()).some(text => text.includes('Alert inline ngoài')),
        `alert inline không bị đưa lên toast :: ${(await texts()).join(' | ')}`);

    assert.equal(await success.locator('.ntt-toast__timer').count(), 1, 'toast success phải có thanh đếm tự ẩn');
    assert.equal(await danger.locator('.ntt-toast__timer').count(), 0, 'toast danger không được tự ẩn');

    // Đóng bằng nút ×: gỡ cả toast lẫn alert gốc (không để lại bản ẩn vô hình trong DOM).
    const before = await page.locator('#user-notifications > .alert').count();
    await danger.locator('.ntt-toast__close').click();
    await page.waitForTimeout(250);
    assert.equal(await toast.count(), 1, `nhấn × phải gỡ toast, còn lại ${await toast.count()} :: ${(await texts()).join(' | ')}`);
    assert.equal(await page.locator('#user-notifications > .alert').count(), before - 1,
        'đóng toast phải gỡ luôn alert gốc tương ứng');

    // Escape: handler nằm trên div toast (AlertToast.tsx:71) nên phím chỉ hoạt động khi focus nằm
    // BÊN TRONG toast. Vòng CI trước mình focus .ntt-toast__body — một <div> không tabindex, nên
    // element.focus() không có tác dụng, phím rơi xuống <body> và toast không đóng (fixture sai,
    // không phải theme sai). Đường bàn phím thật: focus nút × rồi Escape.
    await success.locator('.ntt-toast__close').focus();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    assert.equal(await toast.count(), 0,
        `Escape khi focus ở nút đóng phải gỡ toast, còn lại ${await toast.count()} :: ${(await texts()).join(' | ')}`);

    // core/notification có thể chèn alert bằng JS sau khi trang đã load.
    await page.evaluate((extra) => document.getElementById('user-notifications').insertAdjacentHTML('beforeend', extra),
        pair('Post added.', 'info'));
    await toast.first().waitFor({state: 'visible', timeout: 8000});
    assert.match((await texts()).join('|'), /Post added\./,
        `alert chèn bằng JS sau khi load phải được tiếp quản :: ${(await texts()).join(' | ')}`);

    // reduced-motion: thanh đếm không chạy.
    await page.emulateMedia({reducedMotion: 'reduce'});
    await page.reload({waitUntil: 'load'});
    await toast.first().waitFor({state: 'visible', timeout: 8000});
    const timerName = await toast.filter({hasText: /Bookmark deleted/}).locator('.ntt-toast__timer')
        .evaluate(el => getComputedStyle(el).animationName);
    assert.equal(timerName, 'none', `prefers-reduced-motion phải tắt thanh đếm, thấy animation-name=${timerName}`);
    await page.emulateMedia({reducedMotion: 'no-preference'});

    // Không chạy JS: fallback thuần CSS phải trả alert về hiển thị, và không được tạo toast.
    const noJs = await browser.newPage({viewport: {width: 1280, height: 800}});
    await noJs.goto(`${url}/nojs`, {waitUntil: 'load'});
    await noJs.waitForTimeout(2400);
    const fallbackAlert = noJs.locator('#user-notifications > .alert').first();
    const fallbackVisibility = await fallbackAlert.evaluate(el => getComputedStyle(el).visibility);
    assert(await fallbackAlert.isVisible(), `không có JS thì alert flash phải tự hiện lại (fallback CSS 2s), thấy visibility=${fallbackVisibility}`);
    // Mép của alert flash phải trùng mép thẻ bên dưới (fix "rộng hơn card 15px mỗi bên").
    // Đo ở trang KHÔNG JS: ở trang có JS alert bị .ntt-alert-toasted{display:none} nên boundingBox()
    // trả null — chính là lỗi làm fixture này đỏ vòng trước (đo phần tử không còn trong layout).
    const alertBox = await fallbackAlert.boundingBox();
    const cardBox = await noJs.locator('#region-main .card').boundingBox();
    assert(alertBox && cardBox,
        `phải đo được alert và card ở trang không JS: alert=${JSON.stringify(alertBox)} card=${JSON.stringify(cardBox)}`);
    assert(Math.abs(alertBox.x - cardBox.x) <= 1 && Math.abs((alertBox.x + alertBox.width) - (cardBox.x + cardBox.width)) <= 1,
        'alert flash phải căn đúng mép thẻ bên dưới: '
        + `alert=${JSON.stringify({x: Math.round(alertBox.x), r: Math.round(alertBox.x + alertBox.width)})} `
        + `card=${JSON.stringify({x: Math.round(cardBox.x), r: Math.round(cardBox.x + cardBox.width)})}`);
    assert.equal(await noJs.locator('#ntt-toast-stack').count(), 0, 'không có JS thì không được tạo toast');
    if (errors.length) problems.push(...errors);
} finally {
    await browser.close();
    server.close();
}
if (problems.length) throw new Error(`Lỗi trang khi chạy island AlertToast: ${problems.slice(0, 6).join(' ;; ')}`);
console.log('PASS: alert flash + AlertToast toast (mount/thứ tự, góc trên phải, ẩn alert gốc, mép 15px, timer, ×/Escape, JS muộn, reduced-motion, fallback không JS)');
