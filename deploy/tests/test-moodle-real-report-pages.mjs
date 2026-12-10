// Disposable Compose Moodle: real custom reports and preferences pages.
import assert from 'node:assert/strict';
import {loginInto} from './moodle_login.mjs';
for (const key of ['PLAYWRIGHT_MODULE','CHROMIUM_PATH']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
let step='login';
try {
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const url='http://moodle.local:8001/reportbuilder/index.php';
 await loginInto(page, url);  // chờ điều kiện thật, không đua waitForNavigation
 await page.goto(url);step='reportbuilder';
 assert.equal(await page.locator('body').getAttribute('id'),'page-admin-reportbuilder-index');
 const transparent=/^rgba\(\d+, \d+, \d+, 0\)$/;
 const bg=sel=>page.locator(sel).evaluate(el=>getComputedStyle(el).backgroundColor);
 await page.locator('.reportbuilder-wrapper').waitFor();
 for(const sel of ['#region-main','.secondary-navigation .navigation','.reportbuilder-wrapper']) assert.match(await bg(sel),transparent,sel);
 assert.notEqual(await page.locator('.reportbuilder-wrapper').evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
 assert.equal(await page.locator('[data-action=report-create]').count(),1,'new report Moodle action remains');
 // The mounted navigation must be React's measured landmark, with Moodle's
 // actual links. Compare the border boxes rather than a synthetic viewport width.
 // Đọc token màu NỀN (giữ alpha): dùng background-color, không dùng `color`.
async function tokenSoft(page) {
    return page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.backgroundColor = 'var(--ntt-primary-soft)';
        document.body.append(probe);
        const value = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return value;
    });
}
step='report React nav and geometry';
 await page.waitForFunction(()=>document.querySelector('.secondarynav-tabbar.secondarynav-measured nav .mds-nav-pill'));
 assert.ok(await page.locator('.secondarynav-tabbar nav a[href]').count(),'React navigation links');
 for(const width of [1440,390]) for(const dark of [false,true]) for(const rtl of [false,true]) {
    await page.setViewportSize({width,height:900});
    await page.evaluate(({dark,rtl})=>{document.documentElement.dataset.bsTheme=dark?'dark':'light';document.documentElement.dir=rtl?'rtl':'ltr';},{dark,rtl});
    await page.waitForTimeout(300); // ResizeObserver settles the React overflow split.
    const result=await page.evaluate(()=>{
        const nav=document.querySelector('.secondary-navigation .navigation').getBoundingClientRect();
        const content=document.querySelector('.reportbuilder-wrapper').getBoundingClientRect();
        const pill=document.querySelector('.secondarynav-tabbar .mds-nav-pill.active, .secondarynav-tabbar .mds-nav-pill--selected');
        const s=pill && getComputedStyle(pill);
        return {left:nav.left-content.left,right:nav.right-content.right,navLeft:nav.left,navRight:nav.right,pill:s&&{bg:s.backgroundColor,radius:s.borderTopLeftRadius,weight:s.fontWeight,border:s.borderBottomWidth}};
    });
    // Hợp đồng HÌNH HỌC đúng, rút từ số đo thật trên Moodle (899f22481):
    // navLeft=56, navRight=1384 trong khi wrapper 71..1369  =>  left=-15, right=+15, ĐỐI XỨNG.
    // Đó là "thanh tab bleed hết nửa gutter .container-fluid" ($grid-gutter-width 30px, padding-x 15px).
    // Nếu theme QUÊN bleed thì hai mép lệch pha (0 và +30), nên kiểm được là TÍNH ĐỐI XỨNG + độ lệch
    // không quá một gutter — chứ không phải "|left| < 1px" của bản thiết kế cũ.
    assert.ok(Math.abs(result.left + result.right) <= 1,
        `hai mép thanh tab phải đối xứng quanh khối nội dung: ${JSON.stringify({width,dark,rtl,result})}`);
    assert.ok(Math.abs(result.left) <= 24,
        `độ lệch mỗi mép phải nằm trong một gutter: ${JSON.stringify({width,dark,rtl,result})}`);
    console.log(`GEOMETRY ${JSON.stringify({width,dark,rtl,result})}`);
    assert.ok(result.pill,'active React tab');
    // Cùng họ expectation cũ như test-moodle-real-quiz-grade (a0858f113 đã sửa bên đó): "tab đang chọn
    // trong suốt + gạch chân 2px" là thiết kế GẠCH CHÂN. ntt-nav-pill-active() hiện là nền
    // --ntt-primary-soft, border:none, bo góc, chữ 600. tokenSoft() đọc qua background-color vì dark
    // dùng rgba(...) và computed `color` sẽ mất alpha (3970bf453).
    const soft = await tokenSoft(page);
    assert.ok(result.pill.bg === soft,
        `tab đang chọn phải nền pill ${soft}, thấy ${result.pill.bg}: ${JSON.stringify({width,dark,rtl})}`);
    assert.equal(result.pill.border, '0px', `tab đang chọn không còn gạch chân: ${JSON.stringify({width,dark,rtl,result})}`);
    // borderBottomLeftRadius vô nghĩa với thiết kế mới (không còn gạch chân); đọc borderTopLeftRadius.
    assert.notEqual(result.pill.radius, '0px', `pill phải bo góc: ${JSON.stringify({width,dark,rtl,result})}`);
    assert.equal(result.pill.weight, '600', `tab đang chọn chữ 600: ${JSON.stringify({width,dark,rtl,result})}`);
    assert.ok(result.navLeft>=-1 && result.navRight<=width+1,`nav fits viewport: ${JSON.stringify({width,dark,rtl,result})}`);
 }
 await page.setViewportSize({width:1440,height:900});
 await page.evaluate(()=>{document.documentElement.dataset.bsTheme='light';document.documentElement.dir='ltr';});
 step='report filter';
 const filter=page.locator('#dropdownFiltersButton');await filter.click();
 assert.equal(await filter.getAttribute('aria-expanded'),'true');
 await page.locator('.filters-dropdown.show').waitFor({state:'visible'});await filter.click();
 step='preferences';await page.goto('http://moodle.local:8001/user/preferences.php');
 assert.equal(await page.locator('body').getAttribute('id'),'page-user-preferences');
 const card=page.locator('#region-main .card').first();await card.waitFor();
 assert.match(await bg('#region-main'),transparent);assert.match(await card.evaluate(el=>getComputedStyle(el).backgroundColor),transparent);
 assert.notEqual(await card.evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
 assert.equal(await page.locator('#page-header .page-header-image .userpicture, #page-header .page-header-image .userinitials').first().evaluate(el=>getComputedStyle(el).width),'40px');
 const href=await card.locator('a[href]').first().getAttribute('href');assert.ok(href,'Moodle preference links remain');
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true,'preferences fit mobile');
 await page.evaluate(()=>document.documentElement.dataset.bsTheme='dark');assert.match(await bg('#region-main'),transparent);
 console.log('PASS: real Moodle report builder filter and preferences links, transparent light/dark and mobile');
} catch(error) {
 console.error(`REPORT PAGES CI STEP ${step}: ${error.message.split('\n').slice(0,3).join(' ')}`);throw error;
} finally {await browser.close();}
