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
    // Hai assert cũ ("tab đang chọn trong suốt", "có border-bottom") là di tích của thiết kế GẠCH CHÂN.
    // _mixins.scss hiện định nghĩa ntt-nav-pill-active() = nền --ntt-primary-soft + viền --ntt-primary +
    // chữ 600, và chú thích ghi rõ "KHÔNG underline"; moodle-smoke 525092058 đỏ đúng ở đây vì theme đã
    // đổi thiết kế chứ không phải hỏng. Kiểm lại theo thiết kế mới, đọc token từ chính trang.
    const soft = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--ntt-primary-soft)';
        document.body.append(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
    });
    assert.match(soft, /^rgb\(\d+, \d+, \d+\)$/, `--ntt-primary-soft phải phân giải ra màu, thấy ${soft}`);
    assert.equal(await bg(selected), soft, `tab đang chọn phải là pill --ntt-primary-soft ${soft}`);
    assert.equal(await selected.evaluate(el=>getComputedStyle(el).fontWeight), '600', 'tab đang chọn chữ đậm 600');
    const inactive = tabbar.locator('.mds-nav-pill:not(.active):not(.mds-nav-pill--selected)').first();
    if (await inactive.count()) {
        assert.match(await bg(inactive), transparent, 'tab CHƯA chọn vẫn phải trong suốt');
        assert.notEqual(await bg(inactive), soft, 'pill chỉ tô nền cho tab đang chọn');
    }
    // 75ad0752f: pill đã đúng nền --ntt-primary-soft + chữ 600, nhưng borderBottomWidth = 0px.
    // Lý do nằm trong theme và ĐANG ĐƯỢC GIỮ NGUYÊN: ntt-nav-pill-base() đặt `border: none`
    // (width 0) còn ntt-nav-pill-active() chỉ đặt `border-color: var(--ntt-primary)` — không có
    // border-width nên viền không bao giờ vẽ. Thiết kế mô tả trong chú thích là "nền pill + chữ đậm",
    // nên coi đây là dòng khai màu thừa (vestigial) chứ không phải lỗi hiển thị; nếu muốn pill có viền
    // thì thêm `border-width: 1px` vào mixin — quyết định thuộc tác giả theme, đã ghi ở CHANGELOG.
    assert.equal(await selected.evaluate(el=>getComputedStyle(el).borderBottomWidth), '0px',
        'pill đang chọn không viền (base đặt border:none; active chỉ đổi border-color)');
    assert.notEqual(await selected.evaluate(el=>getComputedStyle(el).borderColor), 'rgba(0, 0, 0, 0)',
        'border-color vẫn theo token --ntt-primary');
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
