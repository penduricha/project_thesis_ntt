// Browser test for the React island with Moodle's shipped React/autoinit assets.
// PLAYWRIGHT_MODULE=/path/to/playwright-core/index.mjs CHROMIUM_PATH=/path/to/chromium node deploy/tests/test-moodle-react-filter.mjs
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.PLAYWRIGHT_MODULE || !process.env.CHROMIUM_PATH) {
    throw new Error('Set PLAYWRIGHT_MODULE and CHROMIUM_PATH to run this browser test.');
}
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const moodle = resolve('php_moodle_503/moodle-latest-503/moodle');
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
    '/filter.js': dev ? 'public/local/nttchat/js/esm/build/GroupFilter.dev.js' : 'public/local/nttchat/js/esm/build/GroupFilter.js',
    '/styles.css': 'public/local/nttchat/styles.css',
    '/groups.min.js': 'public/local/nttchat/amd/build/groups.min.js',
};
const imports = {
    react: '/react.js', 'react/jsx-runtime': '/jsx.js', 'react/jsx-dev-runtime': '/jsx.js', 'react-dom': '/react-dom.js', 'react-dom/client': '/client.js',
    '@moodle/lms/core/react_autoinit': '/autoinit.js', '@moodle/lms/core/mount': '/mount.js',
    '@moodle/lms/core/profiler': '/profiler.js', '@moodle/lms/core/pending': '/pending.js',
    '@moodle/lms/local_nttchat/GroupFilter': '/filter.js',
};
const html = `<!doctype html><html><head><link rel="stylesheet" href="/styles.css">
<style>.card{display:flex}.d-none{display:none!important}</style>
<script type="importmap">${JSON.stringify({imports})}</script>
<script>window.M={cfg:{jsrev:${dev ? -1 : 1}},util:{js_pending(){},js_complete(){}}};</script></head><body>
<div class="local-nttchat" data-region="nttchat-page">
<div id="island" data-react-component="@moodle/lms/local_nttchat/GroupFilter"
 data-react-props='{"label":"Lọc nhóm theo tên","nomatches":"Không có nhóm nào khớp."}'></div>
<div data-region="groups">
 <article class="card" data-region="group"><span data-region="group-name">Nhóm Ôn Tập</span><button data-action="manage">Manage</button></article>
 <article class="card" data-region="group"><span data-region="group-name">Lớp Đồ Án</span></article>
</div><p data-region="empty" class="d-none">Empty</p></div>
<script>window.actions=0;document.querySelector('[data-region="nttchat-page"]').addEventListener('click',e=>{if(e.target.dataset.action)window.actions++});</script>
<script type="module">import '@moodle/lms/core/react_autoinit';</script></body></html>`;
// The existing AMD controller is real; only its AJAX/template dependencies are mocked.
const legacyHtml = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/styles.css">
<style>.card{display:flex}.d-none{display:none!important}</style>
<script type="importmap">${JSON.stringify({imports})}</script>
<script>
window.M={cfg:{jsrev:${dev ? -1 : 1}},util:{js_pending(){},js_complete(){}}};
window.groupData=[{id:1,name:'Lớp Đồ Án',members:[]},{id:2,name:'Nhóm Ôn Tập',members:[]}];
window.groupCalls=[];
window.define=(name,deps,factory)=>{
 const exports={};
 const ajax={call(requests){const r=requests[0];window.groupCalls.push(r.methodname);
  if(r.methodname==='local_nttchat_rename_group') window.groupData.find(g=>g.id===r.args.groupid).name=r.args.name;
  return [Promise.resolve(r.methodname==='local_nttchat_get_groups'?{groups:window.groupData}:{})]}};
 const notifications={exception(e){throw e}};
 const templates={async renderForPromise(name,ctx){return {html:ctx.groups.map(g=>
  '<article class="card" data-region="group" data-groupid="'+g.id+'"><span data-region="group-name">'+g.name+
  '</span><button data-action="toggle-manage">Manage</button><div data-region="manage" class="d-none">'+
  '<input data-region="rename-input" value="'+g.name+'"><button data-action="rename">Save</button></div></article>').join(''),js:''}},
  replaceNodeContents(target,html){target.innerHTML=html}};
 factory(exports,ajax,notifications,templates,{getString:async k=>k},{showConversation(){},createConversationWithUser(){}});
 window.legacyGroups=exports;
};
</script></head><body><div class="local-nttchat" data-region="nttchat-page">
<div id="island" data-react-component="@moodle/lms/local_nttchat/GroupFilter"
 data-react-props='{"label":"Lọc nhóm theo tên","nomatches":"Không có nhóm nào khớp."}'></div>
<div data-region="groups"></div><p data-region="empty" class="d-none">Empty</p><div data-region="selected"></div></div>
<script src="/groups.min.js"></script><script>window.legacyGroups.init();</script>
<script type="module">import '@moodle/lms/core/react_autoinit';</script></body></html>`;
const server = createServer(async (req, res) => {
    if (req.url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (req.url === '/' || req.url === '/legacy') {
        res.writeHead(200, {'content-type': 'text/html; charset=utf-8'}); res.end(req.url === '/' ? html : legacyHtml); return;
    }
    const file = files[req.url];
    if (!file) { res.writeHead(404); res.end(); return; }
    try {
        res.writeHead(200, {'content-type': file.endsWith('.css') ? 'text/css' : 'text/javascript'});
        res.end(await readFile(resolve(moodle, file)));
    } catch (error) { res.destroy(error); }
});
await new Promise((resolveStart) => server.listen(0, '127.0.0.1', resolveStart));
let browser;
try {
    browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox']});
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const input = page.locator('#nttchat-filter-groups');
    await input.waitFor();
    let laterRequests = 0;
    page.on('request', () => laterRequests++);
    const cards = page.locator('[data-region="group"]');
    assert.equal(await cards.count(), 2);
    await input.fill('do an');
    await page.waitForFunction(() => document.querySelectorAll('[data-region="group"]')[0].hidden);
    assert.equal(await cards.nth(0).isVisible(), false);
    assert.equal(await cards.nth(1).isVisible(), true);
    await input.fill('on tap');
    await page.waitForFunction(() => document.querySelectorAll('[data-region="group"]')[1].hidden);
    await page.locator('[data-action="manage"]').click();
    assert.equal(await page.evaluate(() => window.actions), 1, 'legacy delegated action still works');
    await input.fill('not found');
    await page.getByRole('status').getByText('Không có nhóm nào khớp.').waitFor();
    await page.evaluate(() => {
        document.querySelector('[data-region="groups"]').innerHTML = '<article class="card" data-region="group"><span data-region="group-name">Not Found New</span></article>';
    });
    await page.waitForFunction(() => !document.querySelector('[role="status"]').textContent);
    assert.equal(await cards.first().isVisible(), true, 'filter reapplied after legacy list render');
    assert.equal(laterRequests, 0, 'filtering makes no network requests');
    await input.fill('zzz');
    await page.waitForFunction(() => document.querySelector('[data-region="group"]').hidden);
    await page.evaluate(() => document.querySelector('#island').remove());
    await page.waitForFunction(() => !document.querySelector('[data-region="group"]').hidden);
    assert.equal(await cards.first().isVisible(), true, 'unmount restores cards');
    // Exercise the unmodified AMD controller with mocked API/template services.
    await page.goto(`http://127.0.0.1:${server.address().port}/legacy`);
    const legacyInput = page.locator('#nttchat-filter-groups');
    await legacyInput.waitFor();
    await page.waitForFunction(() => document.querySelectorAll('[data-region="group"]').length === 2);
    await legacyInput.fill('do an');
    await page.waitForFunction(() => document.querySelectorAll('[data-region="group"]')[1].hidden);
    await page.locator('[data-action="toggle-manage"]').first().click();
    await page.locator('[data-region="rename-input"]').first().fill('Đồ án mới');
    await page.locator('[data-action="rename"]').first().click();
    await page.waitForFunction(() => window.groupCalls.includes('local_nttchat_rename_group') &&
        document.querySelector('[data-region="group-name"]').textContent === 'Đồ án mới');
    await page.waitForFunction(() => document.querySelectorAll('[data-region="group"]')[1].hidden);
    assert.equal(await legacyInput.inputValue(), 'do an');
    assert.equal(await page.locator('[data-region="group"]').first().isVisible(), true);
    assert.deepEqual(await page.evaluate(() => window.groupCalls), [
        'local_nttchat_get_groups', 'local_nttchat_rename_group', 'local_nttchat_get_groups',
    ]);
    assert.deepEqual(errors, []);
    // If React cannot load, the old page/controller still performs its operations.
    const fallback = await browser.newPage();
    await fallback.route('**/filter.js', (route) => route.abort());
    await fallback.goto(`http://127.0.0.1:${server.address().port}/legacy`);
    await fallback.waitForFunction(() => document.querySelectorAll('[data-region="group"]').length === 2);
    await fallback.locator('[data-action="toggle-manage"]').first().click();
    await fallback.locator('[data-region="rename-input"]').first().fill('Fallback');
    await fallback.locator('[data-action="rename"]').first().click();
    await fallback.waitForFunction(() => document.querySelector('[data-region="group-name"]').textContent === 'Fallback');
    await fallback.close();
    console.log(`PASS (${dev ? 'developer' : 'production'}): Moodle React autoinit, Vietnamese filtering, AMD actions, rerender, cleanup and fallback`);
} finally {
    if (browser) await browser.close();
    await new Promise((resolveClose) => server.close(resolveClose));
}
