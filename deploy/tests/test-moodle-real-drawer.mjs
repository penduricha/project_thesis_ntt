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
    const courseHeading = page.locator('#page-header .page-header-headings h1');
    const alignment = await courseHeading.evaluate(el => { const head = document.querySelector('#page-header').getBoundingClientRect(); const title = el.getBoundingClientRect(); return {offset: title.left - head.left, max: getComputedStyle(document.querySelector('#page-header')).maxWidth}; });
    assert.equal(alignment.max, 'none', 'course heading is not centered in a fixed-width header');
    assert.ok(alignment.offset < 40, `course title aligns to content edge: ${JSON.stringify(alignment)}`);
    assert.match(await page.locator('#region-main').evaluate(el => getComputedStyle(el).backgroundColor), /^rgba\(\d+, \d+, \d+, 0\)$/, 'course content is transparent');
    const sectionInner = page.locator('.course-section .section-content-inner').first();
    if (await sectionInner.count()) {
        assert.match(await sectionInner.evaluate(el => getComputedStyle(el).backgroundColor), /^rgba\(\d+, \d+, \d+, 0\)$/, 'section contents are transparent');
        const sectionCard = sectionInner.locator('xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " section-item ")][1]');
        assert.equal(await sectionCard.evaluate(el => getComputedStyle(el).borderTopStyle), 'solid', 'real course section has border');
        assert.notEqual(await sectionCard.evaluate(el => getComputedStyle(el).borderTopWidth), '0px', 'real course section border is visible');
    }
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
    assert.equal(await title.evaluate(el => getComputedStyle(el).borderInlineStartWidth), '0px', 'active drawer item has no border');
    await host.locator('.ntt-drawer-current strong').waitFor();
    assert.notEqual((await host.locator('.ntt-drawer-current strong').innerText()).trim(), '');
    await title.evaluate(el => el.classList.remove('pageitem'));
    await drawer.locator('[data-action=closedrawer]').click();
    await page.waitForFunction(() => !document.querySelector('#theme_boost-drawers-courseindex').classList.contains('show'));
    await opener.click();
    await page.waitForFunction(() => document.querySelector('#theme_boost-drawers-courseindex').classList.contains('show'));
    console.log('PASS: real Moodle course drawer open/close, collapse-all, transparent title and React mount (synthetic pageitem)');

    // Exercise Moodle's actual datafilter autocomplete (the same core widget as the QBank filter).
    // The course is disposable; no participant data is modified by selecting a filter value.
    await page.goto(`http://moodle.local:8001/user/index.php?id=${process.env.MOODLE_CI_COURSE_ID}`);
    const filter = page.locator('.filter-group [data-filterregion="filter"]').first();
    const type = filter.locator('select[data-filterfield="type"]');
    await type.waitFor({state: 'visible'});
    // Wait for Moodle's datafilter AMD listeners, not just the initial server-rendered select.
    await page.waitForFunction(() => window.M?.util?.pending_js?.length === 0);
    // Moodle's accessibleChange records the initial value on focus on Linux.
    await type.focus();
    await type.selectOption('roles');
    const input = filter.locator('.form-autocomplete-input input[role="combobox"]');
    await input.waitFor({state: 'visible'});
    const computed = await page.evaluate(() => {
        const row = document.querySelector('.filter-group [data-filterregion="filter"]');
        const a = getComputedStyle(row.querySelector('select[data-filterfield="type"]'));
        const b = getComputedStyle(row.querySelector('.form-autocomplete-input input[role="combobox"]'));
        return Object.fromEntries(['height', 'fontSize', 'lineHeight', 'borderRadius', 'backgroundColor']
            .map(prop => [prop, [a[prop], b[prop]]]));
    });
    for (const [name, [selectValue, inputValue]] of Object.entries(computed)) {
        assert.equal(selectValue, inputValue, `real Moodle filter: ${name} must match`);
    }
    const arrow = filter.locator('.form-autocomplete-downarrow');
    await arrow.click();
    await page.waitForFunction(el => el.getAttribute('aria-expanded') === 'true', await input.elementHandle());
    const listId = (await input.getAttribute('aria-owns')).split(' ')[0];
    const list = page.locator(`[id="${listId}"]`);
    const option = list.locator('[role="option"]:not([aria-disabled="true"])').first();
    await option.waitFor({state: 'visible'});
    const value = await option.getAttribute('data-value');
    await option.click();
    await filter.locator(`.form-autocomplete-selection [data-value="${value}"]`).waitFor({state: 'visible'});
    console.log('PASS: real Moodle participants datafilter styles match and autocomplete selection still works');
} finally { await browser.close(); }
