// CI disposable Moodle only: real grade overview and an empty quiz view.
// Quiz attempts/review are covered by browser fixtures, not this integration test.
import assert from 'node:assert/strict';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'MOODLE_CI_QUIZ_CMID']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
const transparent = /^rgba\(\d+, \d+, \d+, 0\)$/;
const bg = locator => locator.evaluate(el => getComputedStyle(el).backgroundColor);
try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const quizUrl = `http://moodle.local:8001/mod/quiz/view.php?id=${process.env.MOODLE_CI_QUIZ_CMID}`;
    await page.goto(quizUrl);
    for (let i=0; i<2 && page.url().includes('/login/'); i++) {
        await page.locator('input[name=username]').fill('admin');
        await page.locator('input[name=password]').fill('Ci-only-Admin123!');
        await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.locator('#loginbtn').click()]);
        if (page.url().includes('/login/') && i===0) await page.goto(quizUrl);
    }
    if (page.url().includes('/login/')) throw new Error('CI admin login failed for quiz');
    await page.goto(quizUrl);
    assert.equal(await page.locator('body').getAttribute('id'),'page-mod-quiz-view');
    await page.locator('#region-main').waitFor();
    assert.match(await bg(page.locator('#region-main')),transparent,'real quiz region is transparent');
    const tabbar=page.locator('.secondary-navigation .navigation.secondarynav-tabbar');
    await tabbar.waitFor();
    await page.waitForFunction(() => document.querySelector('.secondarynav-tabbar')?.classList.contains('secondarynav-measured'));
    assert.match(await bg(tabbar),transparent,'real Moodle secondary navigation is transparent');
    const selected=tabbar.locator('.mds-nav-pill.active, .mds-nav-pill--selected').first();
    await selected.waitFor();
    assert.match(await bg(selected),transparent,'selected quiz tab is transparent');
    assert.notEqual(await selected.evaluate(el=>getComputedStyle(el).borderBottomWidth),'0px','selected quiz tab has a border');
    const quizLink=tabbar.locator('a[href]').first();
    assert.ok(await quizLink.getAttribute('href'),'real React navigation links are preserved');
    await page.goto('http://moodle.local:8001/grade/report/overview/index.php');
    assert.equal(await page.locator('body').getAttribute('id'),'page-grade-report-overview-index');
    const table=page.locator('#region-main table.generaltable').filter({hasText:'CI Drawer Course'}).first();
    await table.waitFor();
    assert.match(await bg(page.locator('#region-main')),transparent,'real grades canvas is transparent');
    assert.match(await bg(table.locator('thead th').first()),transparent,'real grade table heading is transparent');
    assert.ok(await table.locator('a[href]').count()>0,'Moodle grade course link remains');
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true,'grade overview fits mobile');
    await page.evaluate(()=>document.documentElement.dataset.bsTheme='dark');
    assert.match(await bg(page.locator('#region-main')),transparent,'dark grade canvas is transparent');
    console.log('PASS: real Moodle quiz view, React secondary tabs and grade overview; empty quiz (no attempt)');
} finally {await browser.close();}
