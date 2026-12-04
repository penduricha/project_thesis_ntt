// React DayPicker overview against synthetic Moodle month DOM and the real Moodle React loader.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const root = resolve('php_moodle_503/moodle-latest-503/moodle');
const dev = process.env.MOODLE_JS_DEV === '1';
const files = {
    '/react.js': 'lib/bundles/react/react.js',
    '/jsx.js': dev ? 'lib/bundles/react/jsx-dev-runtime.js' : 'lib/bundles/react/jsx-runtime.js',
    '/react-dom.js': 'lib/bundles/react-dom/react-dom.js',
    '/client.js': dev ? 'lib/bundles/react-dom/client.development.js' : 'lib/bundles/react-dom/client.js',
    '/autoinit.js': 'public/lib/js/esm/build/react_autoinit.js',
    '/mount.js': 'public/lib/js/esm/build/mount.js',
    '/profiler.js': 'public/lib/js/esm/build/profiler.js',
    '/pending.js': 'public/lib/js/esm/build/pending.js',
    '/calendar.js': `public/theme/ntt/js/esm/build/CalendarQuickView${dev ? '.dev' : ''}.js`,
};
const imports = {react:'/react.js', 'react/jsx-runtime':'/jsx.js', 'react/jsx-dev-runtime':'/jsx.js', 'react-dom':'/react-dom.js',
    'react-dom/client':'/client.js', '@moodle/lms/core/react_autoinit':'/autoinit.js', '@moodle/lms/core/mount':'/mount.js',
    '@moodle/lms/core/profiler':'/profiler.js', '@moodle/lms/core/pending':'/pending.js', '@moodle/lms/theme_ntt/CalendarQuickView':'/calendar.js'};
const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><script type="importmap">${JSON.stringify({imports})}</script><script>window.M={cfg:{jsrev:${dev ? -1 : 1}},util:{js_pending(){},js_complete(){}}}</script></head>
<body id="page-calendar-view"><div data-template="core_calendar/month_detailed"><div class="ntt-calendar-island" data-title="Month overview" data-toggle="Show overview" data-hint="Select a date"><div data-react-component="@moodle/lms/theme_ntt/CalendarQuickView"></div></div><div class="calendarwrapper" data-view="month" data-year="2026" data-month="12"><table class="calendarmonth"><tbody></tbody></table></div></div>
<script>window.drawMonth=(year,month)=>{const wrapper=document.querySelector('.calendarwrapper');wrapper.dataset.year=year;wrapper.dataset.month=month;let html='',start=(new Date(Date.UTC(year,month-1,1)).getUTCDay()+6)%7,n=new Date(Date.UTC(year,month,0)).getUTCDate();for(let i=0;i<42;i++){if(i%7===0) html+='<tr>';const d=i-start+1;html+=d>0&&d<=n?'<td class="'+(d===4?'day hasevent today':'day')+'" data-region="day" data-day="'+d+'" data-day-timestamp="'+Date.UTC(year,month-1,d)/1000+'">'+(d===4?'<a data-action="view-day-link" href="#event">Event</a><ul><li data-region="event-item" data-eventtype-user="1">Event</li></ul>':d)+'</td>':'<td class="dayblank"></td>';if(i%7===6)html+='</tr>'}wrapper.querySelector('tbody').innerHTML=html};window.drawMonth(2026,12);</script><script type="module">import '@moodle/lms/core/react_autoinit';</script></body></html>`;
const server = createServer(async (req,res) => {
    if (req.url === '/') {res.writeHead(200, {'content-type':'text/html; charset=utf-8'}); return res.end(html);}
    if (!files[req.url]) {res.writeHead(404); return res.end();}
    try {res.writeHead(200, {'content-type':'text/javascript'}); res.end(await readFile(resolve(root,files[req.url])));} catch(e){res.destroy(e);}
});
await new Promise(done => server.listen(0,'127.0.0.1',done));
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
try {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const host=page.locator('.ntt-calendar-island');
    await host.getByRole('button',{name:'Show overview'}).click();
    await host.locator('.rdp-root').waitFor();
    assert.equal(await host.locator('.ntt-calendar-has-event').count(),1);
    assert.equal((await host.locator('.rdp-today').innerText()).trim(),'4','today follows Moodle, not browser timezone');
    await page.locator('[data-region=event-item]').evaluate(el => el.dataset.eventFiltered='true');
    await page.waitForFunction(() => document.querySelectorAll('.ntt-calendar-has-event').length === 0);
    await page.locator('[data-region=event-item]').evaluate(el => el.dataset.eventFiltered='false');
    await page.waitForFunction(() => document.querySelectorAll('.ntt-calendar-has-event').length === 1);
    assert.equal(await host.locator('.rdp-weekday').count(),7);
    assert.equal(await host.locator('.rdp-weekday').first().textContent(),'Mo');
    await host.locator('.ntt-calendar-has-event button').click();
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-action')),'view-day-link');
    assert.equal(await page.locator('.calendarwrapper td[data-region=day]').count(),31,'core calendar remains intact');
    await page.evaluate(() => window.drawMonth(2027,1));
    await page.waitForFunction(() => document.querySelector('.rdp-caption_label')?.textContent?.includes('2027'));
    assert.equal(await page.locator('.calendarwrapper td[data-region=day]').count(),31);
    await page.evaluate(() => { document.querySelector('.calendarwrapper').dataset.year='1448'; });
    await page.waitForFunction(() => !document.querySelector('.ntt-calendar-quick button'));
    assert.equal(await page.locator('.calendarwrapper td[data-region=day]').count(),31,'non-Gregorian fallback retains Moodle');
    await page.close();
    const fallback=await browser.newPage(); await fallback.route('**/calendar.js', route=>route.abort());
    await fallback.goto(`http://127.0.0.1:${server.address().port}/`);
    assert.equal(await fallback.locator('.calendarwrapper td[data-region=day]').count(),31);
    await fallback.locator('a[data-action="view-day-link"]').click();
    await fallback.close();
    console.log(`PASS (${dev?'developer':'production'}): React calendar overview, Moodle delegation, month update and fallback`);
} finally {await browser.close(); await new Promise(done=>server.close(done));}
