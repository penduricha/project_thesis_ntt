// ONLY against the disposable CI Moodle created by ci_moodle_compose_smoke.sh.
// Uses Moodle's actual edit switch, grader form, CSRF checks and action menu;
// PHP/database verification is performed independently by the shell script.
import assert from 'node:assert/strict';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'MOODLE_CI_GRADE_FIXTURE']) {
    if (!process.env[key]) throw new Error(`Set ${key}`);
}
const {course, item, first, second} = JSON.parse(process.env.MOODLE_CI_GRADE_FIXTURE);
for (const value of [course, item, first, second]) assert.ok(Number.isSafeInteger(value) && value > 0);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH, args:['--no-sandbox']});
let step = 'login';
try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const url = `http://moodle.local:8001/grade/report/grader/index.php?id=${course}`;
    await page.goto(url);
    for (let i=0; i<2 && page.url().includes('/login/'); i++) {
        await page.locator('input[name=username]').fill('admin');
        await page.locator('input[name=password]').fill('Ci-only-Admin123!');
        await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.locator('#loginbtn').click()]);
        if (page.url().includes('/login/') && i===0) await page.goto(url);
    }
    if (page.url().includes('/login/')) throw new Error('CI admin login failed');
    await page.goto(url);
    await page.locator('#user-grades').waitFor({state:'visible'});
    const endTour = page.locator('[data-flexitour=container] [data-role=end]:visible').first();
    try { await endTour.waitFor({state:'visible',timeout:5000}); await endTour.click(); }
    catch (error) { if (error.name !== 'TimeoutError') throw error; }
    const editSwitch = page.locator('.editmode-switch-form input[name=setmode]');
    step = 'editing switch';
    await page.waitForFunction(() => document.querySelector('.editmode-switch-form input[name=setmode]')?.dataset.editSwitchInitialised === '1');
    if (!await editSwitch.isChecked()) {
        await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}), editSwitch.check()]);
    }
    const input = page.locator(`#grade_${first}_${item}`);
    const other = page.locator(`#grade_${second}_${item}`);
    step = 'editing form';
    await input.waitFor({state:'visible'});
    assert.equal(Number(await input.inputValue()), 64);
    assert.equal(Number(await other.inputValue()), 88);
    assert.equal(await page.locator('#gradereport_grader').count(), 1, 'Moodle grading form present');
    await input.fill('101');
    assert.equal(await input.evaluate(el => el.checkValidity()), false, 'browser enforces Moodle maximum');

    // A malformed sesskey must not persist a change; the next page is rendered
    // from the original Moodle database state, not the input we just submitted.
    step = 'invalid sesskey';
    await input.fill('76');
    await page.locator('#gradereport_grader input[name=sesskey]').evaluate(el => {el.value='ci-invalid-sesskey';});
    await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}), page.locator('#gradersubmit').click()]);
    await input.waitFor({state:'visible'});
    assert.equal(Number(await input.inputValue()), 64, 'invalid CSRF token did not save grade');
    assert.equal(Number(await other.inputValue()), 88, 'other grade unchanged');

    step = 'save valid grade';
    await input.fill('82.5');
    await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}), page.locator('#gradersubmit').click()]);
    await input.waitFor({state:'visible'});
    assert.equal(Number(await input.inputValue()), 82.5, 'saved grade returned by Moodle');
    assert.equal(Number(await other.inputValue()), 88, 'unmodified student grade stays unchanged');
    await page.reload();
    await input.waitFor({state:'visible'});
    assert.equal(Number(await input.inputValue()), 82.5, 'saved grade persists after reload');

    step = 'view mode';
    await page.waitForFunction(() => document.querySelector('.editmode-switch-form input[name=setmode]')?.dataset.editSwitchInitialised === '1');
    await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}), page.locator('.editmode-switch-form input[name=setmode]').uncheck()]);
    const firstCell = page.locator(`#u${first}i${item}`);
    const secondCell = page.locator(`#u${second}i${item}`);
    await firstCell.waitFor({state:'visible'});
    assert.match(await firstCell.innerText(), /82[.,]50/);
    assert.match(await secondCell.innerText(), /88[.,]00/);
    assert.equal(await page.locator('#gradersubmit').count(), 0, 'Moodle view mode is not an edit form');

    step = 'grade item sort menu';
    const menu = page.locator(`#user-grades button[data-type=item][data-id="${item}"]`);
    await menu.click();
    assert.equal(await menu.getAttribute('aria-expanded'), 'true');
    const descending = menu.locator('xpath=..').locator('.dropdown-menu.show a[href*="sort=desc"]');
    await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}), descending.click()]);
    const firstRow = page.locator(`#u${first}i${item}`).locator('xpath=ancestor::tr[1]');
    const secondRow = page.locator(`#u${second}i${item}`).locator('xpath=ancestor::tr[1]');
    const positions = await Promise.all([firstRow.evaluate(el=>el.rowIndex),secondRow.evaluate(el=>el.rowIndex)]);
    assert.ok(positions[1] < positions[0], `descending sort keeps 88 above 82.5: ${positions}`);
    console.log('PASS: real Moodle edit switch, CSRF rejection, numeric grade save/reload, untouched grade and descending menu sort');
} catch (error) {
    console.error(`GRADE SAVE CI STEP ${step}: ${error.message.split('\n').slice(0,4).join(' ')}`);
    throw error;
} finally {await browser.close();}
