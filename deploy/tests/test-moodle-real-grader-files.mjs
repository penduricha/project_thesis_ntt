// Disposable Compose Moodle: actual grader table and private files form.
import {loginInto} from './moodle_login.mjs';
import assert from 'node:assert/strict';
for (const key of ['PLAYWRIGHT_MODULE','CHROMIUM_PATH','MOODLE_CI_COURSE_ID']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH, args:['--no-sandbox']});
let step = 'start';
try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const url = `http://moodle.local:8001/grade/report/grader/index.php?id=${process.env.MOODLE_CI_COURSE_ID}`;
    await loginInto(page, url);
    assert.equal(await page.locator('body').getAttribute('id'),'page-grade-report-grader-index');
    step = 'grader table';
    const table = page.locator('#user-grades');
    await table.waitFor({state:'visible'});
    // CI đỏ ở dòng này mà message chỉ có /GradeStudent/ -> không phân biệt được bảng RỖNG (login
    // chưa tới trang, course chưa có học viên) với bảng có nội dung nhưng CSS che. In đủ cả hai.
    // Message phải NGẮN: GitHub cắt annotation khoảng 200 ký tự, bản 160+160 ký tự trước đó mất phần
    // textContent/rows — tức đúng những trường cần để phân biệt "bảng không có dòng nào" với
    // "có dòng nhưng CSS che". Đặt số đếm trước, text cắt còn 40 ký tự.
    const graderText = await table.innerText();
    const graderRaw = await table.textContent();
    const structure = await page.evaluate(() => ({
        rows: document.querySelectorAll('#user-grades tr').length,
        userRows: document.querySelectorAll('#user-grades tr.userrow').length,
        cells: document.querySelectorAll('#user-grades td.cell, #user-grades th.cell').length,
        rawLen: (document.querySelector('#user-grades')?.textContent ?? '').trim().length,
        frozen: document.querySelectorAll('#frozen-header-container, .frozen-container').length,
        hiddenRows: Array.from(document.querySelectorAll('#user-grades tr.userrow'))
            .filter(r => getComputedStyle(r).display === 'none').length,
        // Dòng có thật (rows=4, userRows=1, cells=13 ở bf98244f8) nhưng innerText không chứa tên =>
        // phải thấy tên nằm ở đâu: ô đầu tiên của mỗi userrow, cả textContent lẫn innerText.
        firstCells: Array.from(document.querySelectorAll('#user-grades tr.userrow')).map(r => {
            const c = r.querySelector('td.cell, th.cell');
            return c ? `${(c.textContent || '').trim().slice(0, 24)}/${(c.innerText || '').trim().slice(0, 24)}` : 'no-cell';
        }),
    })).catch(() => null);
    // bf98244f8/31fa1d27e trả lời: ô đầu tiên của .userrow có textContent "CGCI GradeStudent" nhưng
    // innerText "CGCI GRADESTUDENT…" — theme dùng text-transform: uppercase nên innerText khác hẳn
    // chuỗi trong dữ liệu. Kiểm bằng textContent (nội dung) + regex không phân biệt hoa thường;
    // text-transform đã có assert riêng ở chỗ khác nếu cần.
    assert.match(graderRaw ?? '', /GradeStudent/i,
        `bảng grader thiếu học viên CI ${JSON.stringify(structure)} inner="${graderText.replace(/\s+/g, ' ').slice(0, 40)}"`);
    const cell = table.locator('tr.userrow .cell').first();
    assert.match(await page.locator('#region-main').evaluate(el => getComputedStyle(el).backgroundColor), /^rgba\(\d+, \d+, \d+, 0\)$/, 'grader region is transparent');
    assert.match(await table.locator('tr.userrow td.cell:not(.overridden):not(.ajaxoverridden)').first().evaluate(el => getComputedStyle(el).backgroundColor), /^rgba\(\d+, \d+, \d+, 0\)$/, 'ordinary grade cells are transparent');
    const original = await cell.evaluate(el => {window.nttTestCell=el; return getComputedStyle(el).paddingTop;});
    step = 'density button';
    // A first-visit Moodle grader tour overlays the report; dismiss it normally.
    const tourEnd = page.locator('[data-flexitour=container] [data-role=end]:visible').first();
    try { await tourEnd.waitFor({state:'visible', timeout:5000}); await tourEnd.click(); }
    catch (error) { if (error.name !== 'TimeoutError') throw error; }
    const button = page.locator('.ntt-grade-density');
    await button.waitFor({state:'visible'});
    await page.waitForFunction(() => Number(document.querySelector('.ntt-grade-count strong')?.textContent) === document.querySelectorAll('#user-grades tr.userrow').length);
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
    await page.setViewportSize({width:1440,height:900});
    await page.goto('http://moodle.local:8001/user/files.php');
    assert.equal(await page.locator('body').getAttribute('id'),'page-user-files');
    step = 'private files avatar';
    const avatar = page.locator('#page-header .page-header-image .userpicture, #page-header .page-header-image .userinitials').first();
    await avatar.waitFor();
    assert.equal(await avatar.evaluate(el => getComputedStyle(el).width), '40px');
    step = 'private files surfaces';
    const transparent = /^rgba\(\d+, \d+, \d+, 0\)$/;
    const manager = page.locator('#userfilesform .filemanager');
    await page.locator('#userfilesform .filemanager.fm-loaded').waitFor();
    for (const selector of ['#region-main', '#userfilesform .fp-navbar', '#userfilesform .filemanager-container']) {
        assert.match(await page.locator(selector).evaluate(el => getComputedStyle(el).backgroundColor), transparent, selector);
    }
    assert.notEqual(await manager.locator('.filemanager-container').evaluate(el => getComputedStyle(el).borderBottomWidth), '0px');
    const host = page.locator('[data-react-component="@moodle/lms/theme_ntt/PrivateFilesView"]');
    await host.waitFor({state:'attached'});
    await page.waitForFunction(() => document.querySelector('[data-react-component="@moodle/lms/theme_ntt/PrivateFilesView"]')?.dataset.reactMounted === '1');
    assert.equal(await page.locator('.ntt-files-expand').count(), 0, 'empty manager needs no expansion button');
    step = 'private files add';
    const add = page.locator('#userfilesform .fp-btn-add a').first();
    await add.waitFor({state:'visible'});
    await add.click();
    step = 'private file picker';
    const picker = page.locator('.file-picker:visible').first();
    await picker.waitFor({state:'visible'});
    step = 'private file upload';
    await picker.locator('.fp-repo').filter({hasText:'Upload a file'}).first().click();
    await picker.locator('input[name=repo_upload_file]').setInputFiles({name:'ntt-ci-private.txt', mimeType:'text/plain', buffer:Buffer.from('CI private file')});
    await picker.locator('.fp-upload-btn').click();
    await manager.getByText('ntt-ci-private.txt', {exact:false}).first().waitFor({state:'visible'});
    // Exercise the React enhancement against Moodle's live list; the synthetic
    // spacer is removed before saving and is not part of the uploaded content.
    step = 'private files React expansion';
    await manager.locator('.fp-content').evaluate(el => {const spacer=document.createElement('div');spacer.id='ntt-ci-spacer';spacer.style.height='1000px';el.append(spacer);});
    const expand = page.locator('.ntt-files-expand');
    await expand.waitFor({state:'visible'});
    await expand.click(); assert.equal(await expand.getAttribute('aria-pressed'), 'true');
    assert.equal(await manager.locator('.fp-content').evaluate(el => getComputedStyle(el).maxHeight), '900px');
    await expand.click(); await page.locator('#ntt-ci-spacer').evaluate(el => el.remove());
    step = 'private files save';
    await page.locator('#userfilesform [name=submitbutton]').click();
    await page.waitForFunction(() => document.querySelector('#userfilesform .filemanager')?.classList.contains('fm-loaded'));
    await page.reload();
    await page.locator('#userfilesform .filemanager').getByText('ntt-ci-private.txt', {exact:false}).first().waitFor({state:'visible'});
    console.log('PASS: Moodle grader React density and sticky header; private files transparent, React expansion, upload and save');
} catch (error) {
    console.error(`GRADER CI STEP ${step}: ${error.message.split('\n').filter(line => /Timeout|intercepts|outside|visible|waiting for locator/.test(line)).slice(-4).join(' ')}`);
    throw error;
} finally { await browser.close(); }
