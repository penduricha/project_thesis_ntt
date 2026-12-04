// Only for the disposable Moodle created by ci_moodle_compose_smoke.sh.
import assert from 'node:assert/strict';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const url='http://moodle.local:8001/calendar/view.php?view=month';
    await page.goto(url);
    for (let i=0; i<2 && page.url().includes('/login/'); i++) {
        await page.locator('input[name=username]').fill('admin');
        await page.locator('input[name=password]').fill('Ci-only-Admin123!');
        await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.locator('#loginbtn').click()]);
        if (page.url().includes('/login/') && i===0) await page.goto(url);
    }
    if (page.url().includes('/login/')) throw new Error('CI admin login failed for calendar');
    await page.goto(url);
    const host=page.locator('[data-react-component="@moodle/lms/theme_ntt/CalendarQuickView"]');
    await host.waitFor();
    await page.waitForFunction(() => document.querySelector('[data-react-component="@moodle/lms/theme_ntt/CalendarQuickView"]')?.dataset.reactMounted === '1');
    const wrapper=page.locator('.maincalendar .calendarwrapper[data-view="month"]');
    await wrapper.locator('td[data-region=day]').first().waitFor();
    const panel=await page.locator('#page > .main-inner').evaluate(el=>getComputedStyle(el).backgroundColor);
    assert.equal(await page.locator('#region-main').evaluate(el=>getComputedStyle(el).backgroundColor),panel,'calendar canvas matches panel');
    const toggle=host.locator('.ntt-calendar-quick > button');
    await toggle.waitFor();
    await toggle.click();
    await host.locator('.rdp-root').waitFor();
    const coreCell=wrapper.locator('td[data-region=day]').nth(3);
    const day=await coreCell.getAttribute('data-day');
    const count=await wrapper.locator('td[data-region=day]').count();
    await host.locator(`.rdp-day[data-day]`).filter({hasText: new RegExp(`^${day}$`)}).locator('button').click();
    assert.equal(await wrapper.locator('td[data-region=day]').count(),count,'core month is not replaced');
    const oldmonth=await wrapper.getAttribute('data-month');
    await wrapper.locator('.calendar-controls .next').click();
    await page.waitForFunction(old => document.querySelector('.maincalendar .calendarwrapper[data-view="month"]')?.getAttribute('data-month') !== old,oldmonth);
    await host.locator('.rdp-root').waitFor();
    assert.ok(await host.locator('.rdp-day button').count()>27,'React follows Moodle month change');
    assert.ok(await page.locator('.maincalendar [data-action="new-event-button"], .maincalendar [data-action="new-event"]').count() > 0, 'Moodle new-event control remains');
    console.log('PASS: real Moodle calendar React overview, core month and navigation');
} finally {await browser.close();}
