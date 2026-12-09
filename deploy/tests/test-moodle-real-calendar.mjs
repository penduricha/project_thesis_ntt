// Only for the disposable Moodle created by ci_moodle_compose_smoke.sh.
import assert from 'node:assert/strict';
import {loginInto} from './moodle_login.mjs';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const url='http://moodle.local:8001/calendar/view.php?view=month';
    // loginInto: chờ điều kiện "rời /login/" thay vì đua waitForNavigation (moodle-smoke đỏ
    // ngẫu nhiên vì form login POST về chính URL của nó). Xem deploy/tests/moodle_login.mjs.
    await loginInto(page, url);
    await page.goto(url);
    const hosts=page.locator('[data-react-component="@moodle/lms/theme_ntt/CalendarQuickView"]');
    const hostCount=await hosts.count();
    const host=hosts.first();
    try {
        await host.waitFor({state: 'visible', timeout: 15000});
    } catch (e) {
        // Bản cũ chỉ để lại TimeoutError. In rõ ai đang che phần tử để annotation đủ để sửa.
        const why=await host.evaluate(el=>{
            const blockers=[];
            for(let n=el; n && n!==document.documentElement; n=n.parentElement){
                const s=getComputedStyle(n);
                if(s.display==='none'||s.visibility==='hidden'||s.opacity==='0'){
                    const cls=(typeof n.className==='string'?n.className:'').split(' ').filter(Boolean).slice(0,3).join('.');
                    blockers.push(`${n.tagName}${n.id?'#'+n.id:''}${cls?'.'+cls:''}{display:${s.display};visibility:${s.visibility};opacity:${s.opacity}}`);
                }
            }
            const r = el.getBoundingClientRect();
            return {blockers: blockers.slice(0,4), rect: {w: Math.round(r.width), h: Math.round(r.height)},
                    children: el.children.length, innerHTMLLength: el.innerHTML.length,
                    bodyId: document.body.id, path: location.pathname};
        }).catch(()=>'không đọc được phần tử');
        throw new Error(`CalendarQuickView không hiển thị (hostCount=${hostCount}) ${JSON.stringify(why)}`);
    }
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
