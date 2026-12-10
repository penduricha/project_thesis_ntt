// Isolated browser fixture using real Boost CSS, NTT SCSS and Moodle's React loader.
// It does not replace an integration test with Moodle grader/permissions.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {MEDIA_STUBS} from './scss_prelude.mjs';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'SASS_MODULE']) if (!process.env[key]) throw new Error(`Set ${key}`);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const sass = createRequire(import.meta.url)(process.env.SASS_MODULE);
const root = resolve('php_moodle_503/moodle-latest-503/moodle');
const dev = process.env.MOODLE_JS_DEV === '1';
const boost = await readFile(`${root}/public/theme/boost/style/moodle.css`, 'utf8');
const scss = await readFile(`${root}/public/theme/ntt/scss/ntt/_private-files.scss`, 'utf8');
const tables = await readFile(`${root}/public/theme/ntt/scss/ntt/_tables.scss`, 'utf8');
const css = sass.compileString(`$prefix: bs-; $ntt-radius: 8px;\n${MEDIA_STUBS}\n${tables}\n${scss}`, {logger: {warn() {}}}).css;
const files = {
    '/react.js': 'lib/bundles/react/react.js',
    '/jsx.js': dev ? 'lib/bundles/react/jsx-dev-runtime.js' : 'lib/bundles/react/jsx-runtime.js',
    '/react-dom.js': 'lib/bundles/react-dom/react-dom.js',
    '/client.js': dev ? 'lib/bundles/react-dom/client.development.js' : 'lib/bundles/react-dom/client.js',
    '/autoinit.js': 'public/lib/js/esm/build/react_autoinit.js',
    '/mount.js': 'public/lib/js/esm/build/mount.js',
    '/profiler.js': 'public/lib/js/esm/build/profiler.js',
    '/pending.js': 'public/lib/js/esm/build/pending.js',
    '/private-files.js': `public/theme/ntt/js/esm/build/PrivateFilesView${dev ? '.dev' : ''}.js`,
};
const imports = {
    react: '/react.js', 'react/jsx-runtime': '/jsx.js', 'react/jsx-dev-runtime': '/jsx.js',
    'react-dom': '/react-dom.js', 'react-dom/client': '/client.js',
    '@moodle/lms/core/react_autoinit': '/autoinit.js', '@moodle/lms/core/mount': '/mount.js',
    '@moodle/lms/core/profiler': '/profiler.js', '@moodle/lms/core/pending': '/pending.js',
    '@moodle/lms/theme_ntt/PrivateFilesView': '/private-files.js',
};
const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width">
<style>${boost}</style><style>
:root {--ntt-border:#ccd3dd;--ntt-border-strong:#888;--ntt-panel-surface:#fff;--ntt-text:#222;--ntt-text-muted:#555;--ntt-tile:#fff;--ntt-primary:#00549f;--ntt-on-primary-soft:#00549f;--ntt-primary-soft:#e8f1fa}
[data-bs-theme=dark] {--ntt-panel-surface:#212529;--ntt-text:#fff;--ntt-text-muted:#ddd;--ntt-border:#888;--ntt-border-strong:#aaa}
.filemanager .fp-content{overflow:auto;max-height:60px}.filemanager .yui3-datatable-odd .yui3-datatable-cell,.filemanager .yui3-datatable-even .yui3-datatable-cell{background-color:#abc !important}
.filemanager .yui3-datatable-header{background:#abc !important} .filemanager .yui3-datatable-sorted {background:#f00 !important}
.plugin .header {background-color:rgb(99, 88, 77)}
${css}</style><script type="importmap">${JSON.stringify({imports})}</script>
<script>window.M={cfg:{jsrev:${dev ? -1 : 1}},util:{js_pending(){},js_complete(){}}};</script></head>
<body id="page-user-files" class="path-admin"><main id="region-main"><div id="userfilesform"><div class="fitem"><div class="filemanager fm-loaded" id="filemanager-123">
<div class="fp-navbar card"><button id="add">Add</button></div><div class="filemanager-container card"><div class="fm-empty-container">Drop</div><div class="fp-content">
<table class="yui3-datatable"><thead><tr><th class="yui3-datatable-header">File</th></tr></thead><tbody><tr class="yui3-datatable-even"><td class="yui3-datatable-cell" id="plain">Document</td></tr><tr class="yui3-datatable-odd"><td class="yui3-datatable-cell yui3-datatable-sorted" id="sorted">Sorted</td></tr></tbody></table><div style="height:700px"></div>
</div></div></div><div data-react-component="@moodle/lms/theme_ntt/PrivateFilesView" data-react-props='{"clientId":"123","label":"Expand file list"}'></div><button id="save">Save</button></div></div></main>
<div class="table-responsive" id="wrapper"><table class="table generaltable admintable table-striped"><thead><tr><th class="header">Heading</th></tr></thead><tbody><tr><td id="admin-cell">Admin row</td></tr><tr class="table-danger"><td id="state">Danger</td></tr></tbody></table></div>
<table class="plugin generaltable"><thead><tr><th class="header" id="plugin">Plugin status header</th></tr></thead></table>
<script>window.adds=0;window.saves=0;document.querySelector('#add').onclick=()=>window.adds++;document.querySelector('#save').onclick=()=>window.saves++;</script>
<script type="module">import '@moodle/lms/core/react_autoinit';</script></body></html>`;
const server=createServer(async(req,res)=>{
 if(req.url==='/'){res.writeHead(200,{'content-type':'text/html'});return res.end(html);}
 const file=files[req.url];if(!file){res.writeHead(404);return res.end();}
 try{res.writeHead(200,{'content-type':'text/javascript'});res.end(await readFile(resolve(root,file)));}catch(e){res.destroy(e);}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
let browser;
try {
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const width of [390,1440]) for(const dark of [false,true]) {
  const page=await browser.newPage({viewport:{width,height:900}});await page.goto(`http://127.0.0.1:${server.address().port}/`);
  if(dark) await page.evaluate(()=>document.documentElement.dataset.bsTheme='dark');
  const color=sel=>page.locator(sel).evaluate(el=>getComputedStyle(el).backgroundColor);
  for(const sel of ['#region-main','.fp-navbar','.filemanager-container','#plain','#wrapper','#admin-cell']) assert.match(await color(sel),/^rgba\(\d+, \d+, \d+, 0\)$/,sel);
  assert.equal(await color('#plugin'),'rgb(99, 88, 77)','plugin status preserved');
  assert.notEqual(await color('#state'),'rgba(0, 0, 0, 0)','status cell preserved');
  assert.equal(await color('#sorted'),'rgb(170, 187, 204)','YUI sorted status not overridden by theme');
  assert.notEqual(await page.locator('.filemanager-container').evaluate(el=>getComputedStyle(el).borderBottomWidth),'0px');
  const button=page.getByRole('button',{name:'Expand file list'});await button.waitFor();
  const content=page.locator('.fp-content'); const original=await content.evaluate(el=>el.clientHeight);
  await button.click(); assert.equal(await button.getAttribute('aria-pressed'),'true');assert.ok(await content.evaluate(el=>el.clientHeight)>original);
  await button.click();assert.equal(await button.getAttribute('aria-pressed'),'false');
  await page.locator('#add').click();await page.locator('#save').click();assert.deepEqual(await page.evaluate(()=>[window.adds,window.saves]),[1,1]);
  await page.locator('.fp-content > div').evaluate(el=>el.remove());
  await button.waitFor({state:'detached'});
  await page.evaluate(()=>document.body.id='page-user-profile');assert.notEqual(await color('#region-main'),'rgba(0, 0, 0, 0)','private rule is scoped');
  await page.close();
 }
 console.log('PASS: private file manager React expansion, transparent canvas, admin tables, semantic colours and original controls');
} finally {if(browser)await browser.close();await new Promise(done=>server.close(done));}
