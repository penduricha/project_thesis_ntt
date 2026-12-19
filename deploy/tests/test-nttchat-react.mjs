// Kiểm thử trình duyệt giao diện React của local_nttchat trên một Moodle đang chạy thật (không dùng dữ liệu giả).
//
//   PLAYWRIGHT_MODULE=/đường/dẫn/playwright/index.mjs \
//   MOODLE_URL=http://localhost:8000 NTT_USER_A=ten_dang_nhap_a NTT_USER_B=ten_dang_nhap_b \
//   NTT_NAME_B="Họ tên của B" NTT_PASSWORD=... [CHROMIUM_PATH=/đường/dẫn/chromium] \
//   node deploy/tests/test-nttchat-react.mjs
//
// Hai người dùng phải nhắn được cho nhau (ví dụ cùng một khoá học) và tên B phải đủ để tìm ra đúng một người.
// Test gửi một tin nhắn thật từ A sang B và để lại một hội thoại; chạy trên Moodle thử, không chạy trên hệ thống thật.
import assert from 'node:assert/strict';

const need = ['PLAYWRIGHT_MODULE', 'NTT_USER_A', 'NTT_USER_B', 'NTT_NAME_B', 'NTT_PASSWORD'];
const missing = need.filter((name) => !process.env[name]);
if (missing.length) {
    throw new Error('Thiếu biến môi trường: ' + missing.join(', '));
}
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const base = (process.env.MOODLE_URL || 'http://localhost:8000').replace(/\/$/, '');
const browser = await chromium.launch({headless: true, args: ['--no-sandbox'],
    ...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {})});

const login = async (username) => {
    const context = await browser.newContext({viewport: {width: 1300, height: 850}, locale: 'vi-VN'});
    const page = await context.newPage();
    page.problems = [];
    page.on('pageerror', (error) => page.problems.push('pageerror: ' + error.message));
    page.on('response', (response) => {
        if (response.status() >= 400 && /\/esm\//.test(response.url())) {
            page.problems.push(response.status() + ' ' + response.url());
        }
    });
    await page.goto(base + '/login/index.php');
    await page.fill('#username', username);
    await page.fill('#password', process.env.NTT_PASSWORD);
    await Promise.all([page.waitForNavigation(), page.click('#loginbtn')]);
    assert.ok(!page.url().includes('/login/'), 'đăng nhập thất bại: ' + username);
    return page;
};

try {
    const a = await login(process.env.NTT_USER_A);
    const b = await login(process.env.NTT_USER_B);

    // 1. Trang chat gắn được React qua ESM của Moodle; thanh tab đúng ARIA và điều khiển được bằng bàn phím.
    await a.goto(base + '/local/nttchat/chat.php');
    await a.waitForSelector('[role=tab]', {timeout: 15000});
    assert.equal(await a.getAttribute('#nttchat-tab-all', 'aria-selected'), 'true');
    await a.focus('#nttchat-tab-all');
    await a.keyboard.press('ArrowRight');
    assert.equal(await a.getAttribute('#nttchat-tab-direct', 'aria-selected'), 'true', 'ArrowRight chuyển tab');
    await a.keyboard.press('Home');
    assert.equal(await a.getAttribute('#nttchat-tab-all', 'aria-selected'), 'true', 'Home về tab đầu');

    // 2. Trang Nhóm chat: bộ lọc chạy trong trình duyệt, không gọi mạng.
    await a.goto(base + '/local/nttchat/index.php');
    await a.waitForSelector('[data-region="group"]', {timeout: 15000});
    const total = await a.locator('[data-region="group"]').count();
    let requests = 0;
    a.on('request', () => requests++);
    await a.fill('#nttchat-filter-groups', 'zzzz-khong-co-nhom-nay');
    await a.waitForSelector('text=Không có nhóm nào khớp');
    await a.fill('#nttchat-filter-groups', '');
    await a.waitForFunction((n) => document.querySelectorAll('[data-region="group"]').length === n, total);
    assert.equal(requests, 0, 'lọc nhóm không được gọi mạng');

    // 3. A nhắn riêng cho B từ trang Nhóm chat, gửi tin, B nhận được mà không tải lại trang.
    await b.goto(base + '/local/nttchat/chat.php');
    await b.waitForSelector('[role=tab]');
    await a.fill('#nttchat-direct-search', process.env.NTT_NAME_B);
    await a.click('[data-region="direct"] li button, [data-region="direct"] button:has-text("Nhắn tin")');
    await a.waitForURL(/chat\.php\?id=\d+/, {timeout: 15000});
    await a.waitForSelector('textarea[data-region=input]');
    const text = 'kiểm thử React ' + Date.now();
    await a.fill('textarea[data-region=input]', text);
    await a.press('textarea[data-region=input]', 'Enter');
    await a.waitForSelector(`.nttchat-msg.is-mine:has-text("${text}")`, {timeout: 10000});
    await b.waitForSelector(`.nttchat-item:has-text("${text}")`, {timeout: 20000});

    for (const [name, page] of [['A', a], ['B', b]]) {
        assert.deepEqual(page.problems, [], `Người dùng ${name} gặp lỗi: ${page.problems.join(' | ')}`);
    }
    console.log('PASS: React ESM gắn trên chat.php/index.php, tab bàn phím, lọc nhóm không gọi mạng, nhắn riêng và nhận tin');
} finally {
    await browser.close();
}
