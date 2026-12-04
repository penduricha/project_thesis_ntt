// Disposable Compose Moodle: actual grader table and private files form.
import assert from 'node:assert/strict';
for (const key of ['PLAYWRIGHT_MODULE','CHROMIUM_PATH','MOODLE_CI_COURSE_ID']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH, args:['--no-sandbox']});
let step = 'start';
try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const url = `http://moodle.local:8001/grade/report/grader/index.php?id=${process.env.MOODLE_CI_COURSE_ID}`;
    await page.goto(url);
    for (let i=0; i<2 && page.url().includes('/login/'); i++) {
        await page.locator('input[name=username]').fill('admin');
        await page.locator('input[name=password]').fill('Ci-only-Admin123!');
        await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.locator('#loginbtn').click()]);
        if (page.url().includes('/login/') && i===0) await page.goto(url);
    }
    if (page.url().includes('/login/')) throw new Error('CI admin login failed');
    await page.goto(url);
    assert.equal(await page.locator('body').getAttribute('id'),'page-grade-report-grader-index');
    step = 'grader table';
    const table = page.locator('#user-grades');
    await table.waitFor({state:'visible'});
    assert.match(await table.innerText(), /GradeStudent/);
    const cell = table.locator('tr.userrow .cell').first();
    const original = await cell.evaluate(el => {window.nttTestCell=el; return getComputedStyle(el).paddingTop;});
    step = 'density button';
    // A first-visit Moodle grader tour overlays the report; dismiss it normally.
    const tourEnd = page.locator('[data-flexitour=container] [data-role=end]:visible').first();
    try { await tourEnd.waitFor({state:'visible', timeout:5000}); await tourEnd.click(); }
    catch (error) { if (error.name !== 'TimeoutError') throw error; }
    const button = page.locator('.ntt-grade-density');
    await button.waitFor({state:'visible'});
    assert.equal(await button.getAttribute('aria-pressed'), 'false');
    step = 'density click desktop';
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    assert.notEqual(await cell.evaluate(el => getComputedStyle(el).paddingTop), original);
    assert.equal(await cell.evaluate(el => el === window.nttTestCell), true, 'Moodle cells remain intact');
    step = 'density restore desktop';
    await button.click();
    assert.equal(await cell.evaluate(el => getComputedStyle(el).paddingTop), original);
    assert.equal(await table.locator('tr.heading').first().evaluate(el => getComputedStyle(el).position), 'sticky');
    await page.setViewportSize({width:390,height:844});
    step = 'density click mobile';
    const drawer = page.locator('#theme_boost-drawers-courseindex.show');
    if (await drawer.isVisible()) {
        await drawer.locator('[data-action=closedrawer]').click();
        await page.waitForFunction(() => !document.querySelector('#theme_boost-drawers-courseindex')?.classList.contains('show'));
    }
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    step = 'private files page';
    await page.goto('http://moodle.local:8001/user/files.php');
    assert.equal(await page.locator('body').getAttribute('id'),'page-user-files');
    step = 'private files avatar';
    const avatar = page.locator('#page-header .page-header-image .userpicture, #page-header .page-header-image .userinitials').first();
    await avatar.waitFor();
    assert.equal(await avatar.evaluate(el => getComputedStyle(el).width), '40px');
    step = 'private files add';
    const add = page.locator('#userfilesform .fp-btn-add a').first();
    await add.waitFor({state:'visible'});
    await add.click();
    step = 'private file picker';
    await page.locator('.file-picker').first().waitFor({state:'visible'});
    console.log('PASS: Moodle grader rows and React density, sticky header, private files avatar and file picker');
} catch (error) {
    console.error(`GRADER CI STEP ${step}: ${error.message.split('\n').filter(line => /Timeout|intercepts|outside|visible|waiting for locator/.test(line)).slice(-4).join(' ')}`);
    throw error;
} finally { await browser.close(); }
