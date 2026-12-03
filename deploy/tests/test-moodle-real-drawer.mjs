// Only for the disposable CI Compose instance provisioned by ci_moodle_compose_smoke.sh.
// Exercises real Moodle login, template, course index, CSS, AMD controls and React import-map mount.
import assert from 'node:assert/strict';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'MOODLE_CI_COURSE_ID']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox']});
try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}});
    const courseURL = `http://moodle.local:8001/course/view.php?id=${process.env.MOODLE_CI_COURSE_ID}`;
    await page.goto(courseURL);
    for (let attempt = 0; attempt < 2 && page.url().includes('/login/'); attempt++) {
        await page.locator('input[name=username]').fill('admin');
        await page.locator('input[name=password]').fill('Ci-only-Admin123!');
        await Promise.all([page.waitForNavigation({waitUntil: 'domcontentloaded'}), page.locator('#loginbtn').click()]);
        if (page.url().includes('/login/') && attempt === 0) {
            // Reload to obtain a fresh login token if Moodle returned to the form.
            await page.goto(courseURL);
        }
    }
    if (page.url().includes('/login/')) {
        const message = await page.locator('.alert-danger, .loginerrors').allTextContents();
        throw new Error(`CI login failed: ${message.join(' ').trim() || 'returned to login'}`);
    }
    await page.goto(courseURL);
    const drawer = page.locator('#theme_boost-drawers-courseindex');
    const opener = page.locator('[data-target="theme_boost-drawers-courseindex"][data-action="toggle"]');
    if (!await drawer.evaluate(el => el.classList.contains('show'))) await opener.click();
    await drawer.waitFor({state: 'visible'});
    const host = drawer.locator('[data-react-component="@moodle/lms/theme_ntt/DrawerCurrent"]');
    await host.waitFor({state: 'attached'});
    await page.waitForFunction(() => document.querySelector('[data-react-component="@moodle/lms/theme_ntt/DrawerCurrent"]')?.dataset.reactMounted === '1');
    const section = drawer.locator('.courseindex-section').first();
    await section.waitFor();
    const title = section.locator('.courseindex-section-title').first();
    assert.match(await title.evaluate(el => getComputedStyle(el).backgroundColor), /^rgba\(\d+, \d+, \d+, 0\)$/,
        'course index title background must be transparent');
    const collapse = drawer.locator('[data-action=toggleallcourseindexsections]');
    await collapse.waitFor();
    const before = await collapse.getAttribute('aria-expanded');
    await collapse.click();
    await page.waitForFunction(previous => document.querySelector('[data-action=toggleallcourseindexsections]')?.getAttribute('aria-expanded') !== previous, before);
    // Inject a pageitem class only to verify the read-only React status update on the real template.
    // It is not a replacement for exercising an actual activity/quiz navigation.
    await title.evaluate(el => el.classList.add('pageitem'));
    await host.locator('.ntt-drawer-current strong').waitFor();
    assert.notEqual((await host.locator('.ntt-drawer-current strong').innerText()).trim(), '');
    await title.evaluate(el => el.classList.remove('pageitem'));
    await drawer.locator('[data-action=closedrawer]').click();
    await page.waitForFunction(() => !document.querySelector('#theme_boost-drawers-courseindex').classList.contains('show'));
    await opener.click();
    await page.waitForFunction(() => document.querySelector('#theme_boost-drawers-courseindex').classList.contains('show'));
    console.log('PASS: real Moodle course drawer open/close, collapse-all, transparent title and React mount (synthetic pageitem)');
} finally { await browser.close(); }
