// Đăng nhập vào Moodle disposable dùng chung cho các test real-*.mjs.
//
// Lý do có file này: form login của Moodle POST về CHÍNH /login/index.php, nên
// `Promise.all([page.waitForNavigation(), click])` tranh chấp với sự kiện load và thỉnh thoảng
// không thấy navigation nào -> toàn bộ moodle-smoke đỏ ngẫu nhiên (workflow chỉ xanh 2/45 lần
// chạy gần nhất, đỏ trên cả feature tip lẫn master). Ở đây chờ điều kiện thật — URL rời khỏi
// /login/ — có timeout, thử lại vài lần, và khi vẫn fail thì in lý do Moodle báo trên form để
// annotation của CI tự giải thích, không cần tải log.
export async function loginInto(page, url, {username = 'admin', password = 'Ci-only-Admin123!', attempts = 3} = {}) {
    const onLoginPage = () => page.url().includes('/login/');
    // allTextContents (không phải allInnerTexts): từ commit 386bd2c5a, alert nằm trong
    // #user-notifications bị island ẩn bằng display:none — innerText sẽ trả chuỗi rỗng và annotation
    // mất đúng cái mình cần (lý do Moodle từ chối đăng nhập).
    const formError = async () => (await page.locator('.loginerrormessage, #login_form .alert, .alert-danger, #user-notifications .alert')
        .allTextContents().catch(() => [])).join(' | ').replace(/\s+/g, ' ').trim().slice(0, 200);
    let last = 'chưa thử lần nào';
    for (let attempt = 1; attempt <= attempts; attempt++) {
        await page.goto(url, {waitUntil: 'domcontentloaded'});
        if (!onLoginPage()) return;
        await page.locator('input[name=username]').fill(username);
        await page.locator('input[name=password]').fill(password);
        await Promise.all([
            page.waitForLoadState('networkidle', {timeout: 15000}).catch(() => {}),
            page.locator('#loginbtn').click(),
        ]);
        await page.waitForFunction(() => !window.location.href.includes('/login/'), null,
            {timeout: 10000}).catch(() => {});
        if (!onLoginPage()) return;
        last = `lần ${attempt}: ${await formError()} | url=${page.url()}`;
    }
    throw new Error(`login failed for ${username} -> ${url} — ${last}`);
}
