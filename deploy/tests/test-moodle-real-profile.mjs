// Run only against the disposable Moodle created by ci_moodle_compose_smoke.sh.
// Checks the real renderer, React import map, original Moodle link and responsive layout.
import assert from 'node:assert/strict';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox']});
try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}});
    const profileURL = 'http://moodle.local:8001/user/profile.php';
    const onLoginPage = () => page.url().includes('/login/');
    // Moodle báo lỗi đăng nhập ngay trên form; lấy nó để annotation tự giải thích được
    // "sai tài khoản" khác "trang chưa kịp chuyển" thay vì chỉ nói "could not log in".
    const loginError = async () => (await page.locator('.loginerrormessage, #login_form .alert, .alert-danger')
        .allInnerTexts().catch(() => [])).join(' | ').replace(/\s+/g, ' ').trim().slice(0, 200);
    let loggedIn = false;
    let lastFailure = 'chưa thử lần nào';
    for (let attempt = 1; attempt <= 3 && !loggedIn; attempt++) {
        await page.goto(profileURL, {waitUntil: 'domcontentloaded'});
        if (!onLoginPage()) { loggedIn = true; break; }
        await page.locator('input[name=username]').fill('admin');
        await page.locator('input[name=password]').fill('Ci-only-Admin123!');
        // Form login POST về chính /login/index.php nên `waitForNavigation()` của bản cũ
        // tranh chấp với sự kiện load và thỉnh thoảng không thấy navigation nào -> job đỏ
        // ngẫu nhiên (moodle-smoke chỉ xanh 2/45 lần chạy gần nhất). Đợi điều kiện thật:
        // URL không còn ở /login/, có timeout, và thử lại tối đa 3 lần.
        await Promise.all([
            page.waitForLoadState('networkidle', {timeout: 15000}).catch(() => {}),
            page.locator('#loginbtn').click(),
        ]);
        await page.waitForFunction(() => !window.location.href.includes('/login/'), null,
            {timeout: 10000}).catch(() => {});
        loggedIn = !onLoginPage();
        if (!loggedIn) lastFailure = `lần ${attempt}: ${await loginError()} | url=${page.url()}`;
    }
    if (!loggedIn) throw new Error(`Disposable admin could not log in to test profile — ${lastFailure}`);
    await page.goto(profileURL);
    await page.locator('.userprofile .profile_tree > section.node_category').first().waitFor();
    const host = page.locator('[data-react-component="@moodle/lms/theme_ntt/ProfileNavigation"]');
    await host.waitFor();
    await page.waitForFunction(() => document.querySelector('[data-react-component="@moodle/lms/theme_ntt/ProfileNavigation"]')?.dataset.reactMounted === '1');
    const categories = page.locator('.userprofile .profile_tree > section.node_category');
    // A React mount alone is not enough: Moodle silently falls back to Boost CSS
    // when NTT SCSS fails to compile. Check the actual desktop theme and icon.
    assert.notEqual(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ntt-primary').trim()), '', 'NTT theme tokens must be present');
    assert.equal(await page.locator('.profile_tree').evaluate(el => getComputedStyle(el).columnCount), '2', 'NTT desktop profile CSS must load');
    const nav = host.getByRole('navigation');
    assert.equal(await nav.evaluate(el => getComputedStyle(el).display), 'flex', 'NTT navigation CSS must load');
    const icon = await nav.locator('svg').boundingBox();
    assert.ok(icon && icon.width <= 24 && icon.height <= 24, 'navigation icon must not fill the page');
    const panelState = await page.locator('#page > .main-inner').evaluate(el => ({color: getComputedStyle(el).backgroundColor, bodyId: document.body.id, pageClass: el.parentElement.className, targetMatches: el.matches('#page-user-profile #page.drawers > .main-inner')}));
    assert.match(panelState.color, /^rgba\(\d+, \d+, \d+, 0\)$/, `profile panel is transparent: ${JSON.stringify(panelState)}`);
    const header = page.locator('#page-header');
    const headerBox = await header.boundingBox();
    assert.ok(headerBox && headerBox.height <= 100, `desktop profile header should be compact, got ${headerBox?.height}`);
    assert.match(await header.evaluate(el => getComputedStyle(el).backgroundColor), /^rgba\(\d+, \d+, \d+, 0\)$/, 'header is transparent');
    assert.equal(await header.evaluate(el => getComputedStyle(el).backgroundImage), 'none', 'no tinted gradient on profile header');
    const navBox = await nav.boundingBox();
    assert.ok(navBox && Math.abs(headerBox.x - navBox.x) < 2 && Math.abs(headerBox.width - navBox.width) < 2, `header edges must align with profile cards: ${JSON.stringify({headerBox,navBox})}`);
    assert.match(await page.locator('#region-main').evaluate(el => getComputedStyle(el).backgroundColor), /^rgba\(\d+, \d+, \d+, 0\)$/, 'profile inner canvas is transparent');
    const avatar = header.locator('.page-header-image .userpicture, .page-header-image .userinitials').first();
    const avatarBox = await avatar.boundingBox();
    assert.ok(avatarBox && avatarBox.width === 56 && avatarBox.height === 56, 'real profile avatar uses compact dimensions');
    assert.match(await categories.first().evaluate(el => getComputedStyle(el).backgroundColor), /^rgba\(\d+, \d+, \d+, 0\)$/, 'profile cards are transparent');
    assert.match(await nav.evaluate(el => getComputedStyle(el).backgroundColor), /^rgba\(\d+, \d+, \d+, 0\)$/, 'profile navigation is transparent');
    const drawer = page.locator('#theme_boost-drawers-blocks');
    if (await drawer.count()) {
        assert.match(await drawer.evaluate(el => getComputedStyle(el).backgroundColor), /^rgba\(\d+, \d+, \d+, 0\)$/, 'desktop drawer is transparent');
        // Thiết kế của theme (scss/ntt/_drawers.scss): drawer phải có viền TRÁI 1px, KHÔNG có
        // viền trên, đối xứng LTR với drawer trái (viền phải). Assert border-top ở đây là sót lại
        // từ trước khi quyết định đó, và chỉ chạy được trên trang có khối -> đỏ trên dashboard.
        assert.equal(await drawer.evaluate(el => getComputedStyle(el).borderLeftWidth), '1px',
            'right drawer has the theme panel border (left side)');
        assert.equal(await drawer.evaluate(el => getComputedStyle(el).borderTopWidth), '0px',
            'drawer must not grow a top border (theme design: same style both sides, LTR symmetric)');
    }
    await nav.getByRole('button').first().waitFor();
    assert.equal(await nav.getByRole('button').count(), await categories.count(), 'navigation mirrors rendered Moodle categories');
    const heading = (await categories.first().locator('h3').first().textContent()).trim();
    assert.equal((await nav.getByRole('button').first().textContent()).trim(), heading);
    const edit = page.locator('.profile_tree .editprofile a').first();
    await edit.waitFor();
    const originalHref = await edit.getAttribute('href');
    assert.match(originalHref, /\/user\/edit/);
    const count = await categories.count();
    await nav.getByRole('button').last().click();
    assert.equal(await categories.count(), count);
    assert.equal(await edit.getAttribute('href'), originalHref, 'React must not replace or rewrite Moodle links');
    await edit.click();
    await page.waitForURL(/\/user\/edit/);
    await page.goto(profileURL);
    await page.setViewportSize({width: 390, height: 844});
    await page.locator('.ntt-profile-nav button').first().waitFor();
    assert.equal(await page.locator('.profile_tree').evaluate(el => getComputedStyle(el).columnCount), '1');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'mobile page has no horizontal overflow');
    await page.evaluate(() => document.documentElement.dataset.bsTheme = 'dark');
    const card = page.locator('.profile_tree > section').first();
    assert.notEqual(await card.evaluate(el => getComputedStyle(el).color), await card.evaluate(el => getComputedStyle(el).backgroundColor));
    assert.match(await page.locator('#page > .main-inner').evaluate(el => getComputedStyle(el).backgroundColor), /^rgba\(\d+, \d+, \d+, 0\)$/, 'dark profile panel is transparent');
    assert.match(await card.evaluate(el => getComputedStyle(el).backgroundColor), /^rgba\(\d+, \d+, \d+, 0\)$/, 'dark profile card is transparent');
    assert.match(await header.evaluate(el => getComputedStyle(el).backgroundColor), /^rgba\(\d+, \d+, \d+, 0\)$/, 'dark header is transparent');
    assert.match(await page.locator('#region-main').evaluate(el => getComputedStyle(el).backgroundColor), /^rgba\(\d+, \d+, \d+, 0\)$/, 'dark inner canvas is transparent');
    if (await drawer.count()) assert.doesNotMatch(await drawer.evaluate(el => getComputedStyle(el).backgroundColor), /^rgba\(\d+, \d+, \d+, 0\)$/, 'mobile overlay drawer remains opaque');
    await page.setViewportSize({width: 1440, height: 900});
    await page.goto('http://moodle.local:8001/my/');
    await page.locator('#page > .main-inner').waitFor();
    assert.equal(await page.locator('body').getAttribute('id'), 'page-my-index', `expected dashboard, reached ${page.url()}`);
    const dashboardColor = await page.locator('#page > .main-inner').evaluate(el => getComputedStyle(el).backgroundColor);
    const dashboardBodyClass = await page.locator('body').getAttribute('class');
    assert.equal(await page.locator('#region-main').evaluate(el => getComputedStyle(el).backgroundColor), dashboardColor, `dashboard inner canvas matches main panel (${dashboardBodyClass})`);
    const dashboardDrawer = page.locator('#theme_boost-drawers-blocks');
    if (await dashboardDrawer.count()) {
        assert.equal(await dashboardDrawer.evaluate(el => getComputedStyle(el).backgroundColor), dashboardColor, 'dashboard drawer matches main panel');
        // Cùng hợp đồng như trên: viền trái 1px, không viền trên (xem _drawers.scss).
        assert.equal(await dashboardDrawer.evaluate(el => getComputedStyle(el).borderLeftWidth), '1px',
            'dashboard drawer has the theme panel border (left side)');
        assert.equal(await dashboardDrawer.evaluate(el => getComputedStyle(el).borderTopWidth), '0px',
            'dashboard drawer must not have a top border');
    }
    console.log('PASS: real Moodle profile and dashboard surfaces, React navigation, original edit link, mobile and dark styles (drawer checked when present)');
} finally { await browser.close(); }
