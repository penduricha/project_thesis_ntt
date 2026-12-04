// Disposable Compose Moodle: real custom reports and preferences pages.
import assert from 'node:assert/strict';
for (const key of ['PLAYWRIGHT_MODULE','CHROMIUM_PATH']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
let step='login';
try {
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const url='http://moodle.local:8001/reportbuilder/index.php';
 await page.goto(url);
 for(let i=0;i<2 && page.url().includes('/login/');i++) {
    await page.locator('input[name=username]').fill('admin');await page.locator('input[name=password]').fill('Ci-only-Admin123!');
    await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.locator('#loginbtn').click()]);
    if(page.url().includes('/login/')&&i===0) await page.goto(url);
 }
 if(page.url().includes('/login/')) throw new Error('CI admin login failed');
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
        return {left:nav.left-content.left,right:nav.right-content.right,navLeft:nav.left,navRight:nav.right,pill:s&&{bg:s.backgroundColor,radius:s.borderBottomLeftRadius,border:s.borderBottomWidth}};
    });
    assert.ok(Math.abs(result.left)<1 && Math.abs(result.right)<1,`nav/content edges: ${JSON.stringify({width,dark,rtl,result})}`);
    assert.ok(result.pill,'active React tab');assert.match(result.pill.bg,transparent);
    assert.equal(result.pill.radius,'0px');assert.equal(result.pill.border,'2px');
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
