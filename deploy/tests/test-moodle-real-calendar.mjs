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
    // Phân biệt hai trạng thái khác nhau hẳn: (a) module React chưa mount island, (b) mount rồi nhưng
    // readMonth() trả null nên component render <div/> rỗng. Trước đây cả hai đều ra cùng một thông báo.
    try {
        await page.waitForFunction(() => document
            .querySelector('[data-react-component="@moodle/lms/theme_ntt/CalendarQuickView"]')
            ?.dataset.reactMounted === '1', null, {timeout: 20000});
    } catch (e) {
        const mounted = await host.getAttribute('data-react-mounted').catch(() => 'không đọc được');
        const scripts = await page.evaluate(() => ({
            importmap: Array.from(document.querySelectorAll('script[type="importmap"]'))
                .map(s => (s.textContent || '').includes('theme_ntt/CalendarQuickView')).reduce((a, b) => a || b, false),
            hosts: document.querySelectorAll('[data-react-component]').length,
            mounted: document.querySelectorAll('[data-react-mounted="1"]').length,
        })).catch(() => null);
        throw new Error(`CalendarQuickView KHÔNG mount (hostCount=${hostCount}, data-react-mounted=${mounted}, ${JSON.stringify(scripts)})`);
    }
    // Đảo lại giả thuyết cũ. Từ commit cc095c63, island PORTAL nút bật bảng ngày vào hàng tiêu đề
    // `.header.d-flex` (CalendarQuickView.tsx:48-63, 100-102) — nên bản thân host RỖNG và cao 0 THEO
    // THIẾT KẾ. Vòng CI 70c66c01a đo đúng như vậy: hostHtml = '<div class="ntt-calendar-quick"></div>',
    // rect h=0, blockers[] rỗng, và bảng guards cho thấy readMonth() THỎA MÃN mọi điều kiện
    // (daysOk, stampOk, continuityOk, weekStartsOn=1) => month !== null, island đã render.
    // Vậy thứ phải hiển thị là NÚT toggle (ở header nếu portal thành công, hoặc inline nếu không có slot),
    // không phải cái host.
    // Nút phải được tìm ĐÚNG LÀ nút của island. Vòng CI 1545046c5 vượt được bước này nhưng chết ở
    // '.rdp-root to be visible': locator '.header.d-flex button' ăn cả nút khác của header lịch
    // (Today/đóng-giãn), bấm nhầm nút thì panel không bao giờ mở. aria-label của nút đến từ
    // data-toggle trên .ntt-calendar-island (CalendarQuickView.tsx:82 + 99) -> đọc từ DOM, không hằng số.
    const toggleLabel = await page.locator('.ntt-calendar-island').first().getAttribute('data-toggle')
        .catch(() => null);
    assert(toggleLabel, '.ntt-calendar-island phải có data-toggle (ngôn ngữ từ lang/en/theme.php)');
    const toggleBtn = page.locator(`button[aria-label="${toggleLabel}"]`).first();
    try {
        await toggleBtn.waitFor({state: 'visible', timeout: 15000});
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
            return {blockers: blockers.slice(0,4), hostRect: {w: Math.round(r.width), h: Math.round(r.height)},
                    children: el.children.length, innerHTMLLength: el.innerHTML.length,
                    bodyId: document.body.id, path: location.pathname};
        }).catch(()=>'không đọc được phần tử');
        // readMonth() của island trả null vì MỘT trong các điều kiện dưới; in hết để vòng CI sau
        // kết luận được ngay, không phải đoán (rect h=0 nghĩa là island render <div/> rỗng, không phải CSS che).
        const diag = await page.evaluate(() => {
            const root = document.querySelector('[data-template="core_calendar/month_detailed"]');
            const wrapper = root ? root.querySelector('.calendarwrapper[data-view="month"]') : null;
            const table = wrapper ? wrapper.querySelector('table.calendarmonth') : null;
            const days = table ? Array.from(table.querySelectorAll('td[data-region="day"]')) : [];
            const year = Number(wrapper && wrapper.dataset.year), month = Number(wrapper && wrapper.dataset.month);
            const first = days[0];
            return {
                root: Boolean(root),
                wrapperInRoot: Boolean(wrapper),
                wrapperInDoc: document.querySelectorAll('.calendarwrapper[data-view="month"]').length,
                wrapperAttrs: wrapper ? Array.from(wrapper.attributes).map(a => `${a.name}="${a.value}"`).join(' ') : null,
                table: Boolean(table), tableClass: table ? table.className : null,
                year, month,
                expectedDays: Number.isInteger(year) && Number.isInteger(month) ? new Date(Date.UTC(year, month, 0)).getUTCDate() : null,
                dayRegionCells: days.length,
                dayAttrCells: table ? table.querySelectorAll('td[data-day]').length : 0,
                firstDay: first ? first.dataset.day : null,
                firstCol: first ? Array.from(first.parentElement.children).indexOf(first) : null,
                firstStamp: first ? first.dataset.dayTimestamp : null,
                islandInRoot: root ? root.querySelectorAll('.ntt-calendar-island').length : null,
                islandRect: (() => { const i = document.querySelector('.ntt-calendar-island'); if (!i) return null;
                    const r = i.getBoundingClientRect(); return {w: Math.round(r.width), h: Math.round(r.height),
                        display: getComputedStyle(i).display}; })(),
                hostHtml: (document.querySelector('[data-react-component="@moodle/lms/theme_ntt/CalendarQuickView"]')?.innerHTML || '').slice(0, 90),
                // Đúng từng nhánh rời của readMonth() (CalendarQuickView.tsx:10-24) — vòng CI sau chỉ
                // cần nhìn trường nào false là biết island vì sao không vẽ.
                guards: (() => {
                    if (!table || !Number.isInteger(year) || !Number.isInteger(month)) return {stop: 'thiếu table hoặc dataset'};
                    const out = {yearRangeOk: year >= 1900 && year <= 2100, monthOk: month >= 1 && month <= 12,
                        days: days.length, expected: new Date(Date.UTC(year, month, 0)).getUTCDate(),
                        firstDay: first ? first.dataset.day : null};
                    out.daysOk = out.days === out.expected;
                    if (!first) return out;
                    const fc = Array.from(first.parentElement.children).indexOf(first);
                    out.firstCol = fc;
                    out.stampDelta = Math.abs(Number(first.dataset.dayTimestamp) * 1000 - Date.UTC(year, month - 1, 1));
                    out.stampOk = Number.isFinite(out.stampDelta) && out.stampDelta <= 86400000;
                    out.weekStartsOn = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() - fc + 7) % 7;
                    out.continuityOk = days.every((d, i) => Number(d.dataset.day) === i + 1
                        && Array.from(d.parentElement.children).indexOf(d) === (fc + i) % 7);
                    return out;
                })(),
            };
        }).catch(() => 'không đọc được DOM');
        throw new Error(`CalendarQuickView: island đã mount nhưng không tìm thấy nút bật bảng ngày `
            + `(hostCount=${hostCount}) ${JSON.stringify(why)} ${JSON.stringify(diag)}`);
    }
    await page.waitForFunction(() => document.querySelector('[data-react-component="@moodle/lms/theme_ntt/CalendarQuickView"]')?.dataset.reactMounted === '1');
    const wrapper=page.locator('.maincalendar .calendarwrapper[data-view="month"]');
    await wrapper.locator('td[data-region=day]').first().waitFor();
    const panel=await page.locator('#page > .main-inner').evaluate(el=>getComputedStyle(el).backgroundColor);
    assert.equal(await page.locator('#region-main').evaluate(el=>getComputedStyle(el).backgroundColor),panel,'calendar canvas matches panel');
    const toggle=toggleBtn;
    await toggle.waitFor();
    await toggle.click();
    try {
        await host.locator('.rdp-root').waitFor({state: 'visible', timeout: 10000});
    } catch (e) {
        const state = await page.evaluate(label => {
            const b = document.querySelector(`button[aria-label="${label}"]`);
            const h = document.querySelector('[data-react-component="@moodle/lms/theme_ntt/CalendarQuickView"]');
            const panel = h ? h.querySelector('.ntt-calendar-quick-panel') : null;
            return {buttonFound: Boolean(b), ariaExpanded: b ? b.getAttribute('aria-expanded') : null,
                buttonsWithLabel: document.querySelectorAll(`button[aria-label="${label}"]`).length,
                hostHtmlLength: h ? h.innerHTML.length : null,
                panel: Boolean(panel),
                panelStyle: panel ? (({display, visibility, opacity}) => ({display, visibility, opacity}))(getComputedStyle(panel)) : null,
                rdpRoots: document.querySelectorAll('.rdp-root').length};
        }, toggleLabel).catch(() => 'không đọc được');
        throw new Error(`Lịch: bấm nút "${toggleLabel}" rồi mà .rdp-root không hiện ${JSON.stringify(state)}`);
    }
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
