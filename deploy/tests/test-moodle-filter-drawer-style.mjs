// Synthetic DOM based on Moodle's datafilter/form_autocomplete and Navigation/Settings tree templates.
// Tests appearance and preservation of event targets; actual Moodle AJAX/permissions are tested separately in CI.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
for (const name of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'SASS_MODULE']) if (!process.env[name]) throw new Error(`Set ${name}`);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const sass = createRequire(import.meta.url)(process.env.SASS_MODULE);
const base = 'php_moodle_503/moodle-latest-503/moodle/public';
const boost = await readFile(`${base}/theme/boost/style/moodle.css`, 'utf8');
const forms = await readFile(`${base}/theme/ntt/scss/ntt/_forms.scss`, 'utf8');
const drawers = await readFile(`${base}/theme/ntt/scss/ntt/_drawers.scss`, 'utf8');
const navStyles = await readFile(`${base}/blocks/navigation/styles.css`, 'utf8');
const adminStyles = await readFile(`${base}/blocks/settings/styles.css`, 'utf8');
// Rule ẩn tam giác (font-size: 0 + chevron SVG) nằm ở _arrows.scss từ commit e09952d67, không còn
// trong _forms.scss -> bản fixture cũ chỉ nạp _forms + _drawers nên luôn thấy '16px' mà lẽ ra '0px'
// (đỏ trên mọi nhánh). Nạp đủ cả _arrows, và lấy $drawer-right-width từ pre.scss thay vì chép tay.
const arrows = await readFile(`${base}/theme/ntt/scss/ntt/_arrows.scss`, 'utf8');
const preScss = await readFile(`${base}/theme/ntt/scss/pre.scss`, 'utf8');
const drawerRight = (new RegExp('\\$drawer-right-width:\\s*([^;]+)!default').exec(preScss) ?? [])[1]?.trim();
if (!drawerRight) throw new Error('pre.scss không khai báo $drawer-right-width');
const css = sass.compileString(`$prefix: bs-; $ntt-radius: 8px; $border-radius-sm: 6px; $drawer-right-width: ${drawerRight};
@mixin media-breakpoint-down($name) { @media (max-width: 991.98px) { @content; } }
${forms}\n${drawers}\n${arrows}`).css;
const markup = `<!doctype html><html><head><meta charset="utf-8"><style>${boost}</style><style>${navStyles}\n${adminStyles}</style><style>
:root {--ntt-surface:#fff;--ntt-surface-hover:#f1f5fa;--ntt-border:#e3ebf5;--ntt-border-strong:#8596ad;
--ntt-text:#1b2a41;--ntt-text-muted:#5b6b82;--ntt-primary:#004b87;--ntt-arrow:#5b6b82;--ntt-on-primary-soft:#004b87;--ntt-primary-soft:#e8f1fa;}
[data-bs-theme=dark] {--ntt-surface:#212529;--ntt-surface-hover:#343a40;--ntt-border:#495057;--ntt-border-strong:#9aa6b2;
--ntt-text:#f0f2f5;--ntt-text-muted:#c1c9d2;--ntt-on-primary-soft:#a8c9eb;--ntt-primary-soft:#334d63;}
*,*::before,*::after{transition:none !important;animation:none !important}${css}</style></head><body>
<div class="filter-group" style="width:min(100%,800px)"><div data-filterregion="filter"><fieldset><legend class="visually-hidden">Filter 1</legend>
<div class="border-radius my-2 p-2 bg-white border d-flex flex-wrap flex-column flex-md-row align-items-md-center gap-2 mx-0">
<label for="type">Match</label><select class="form-select" data-filterfield="type" id="type"><option>Category</option><option>Other</option></select>
<div data-filterregion="value" class="d-flex flex-column flex-md-row align-items-md-center gap-2"><div data-region="form_autocomplete-input">
<div class="form-autocomplete-input d-md-inline-block me-md-2 position-relative"><input type="text" id="combo" class="form-control" role="combobox" aria-expanded="false" aria-owns="suggestions" placeholder="Type or select..." style="min-width:30ch">
<span class="form-autocomplete-downarrow position-absolute p-1" id="arrow">&#x25BC;</span></div></div>
<div data-region="form_autocomplete-suggestions"><ul class="form-autocomplete-suggestions" id="suggestions" role="listbox" hidden><li role="option" aria-selected="false">Option one</li></ul></div>
<div data-region="form_autocomplete-selection"><span class="form-autocomplete-selection"></span></div></div></div></fieldset></div></div>
<div id="theme_boost-drawers-blocks" style="position:relative;width:min(315px, 100%);padding:8px">
<div class="block block_navigation"><h2 class="card-title">Navigation</h2><ul class="block_tree list" role="tree">
<li role="treeitem" aria-expanded="true" tabindex="0"><p class="tree_item branch"><a href="#dashboard">Dashboard</a></p><ul role="group"><li role="treeitem" aria-expanded="false" tabindex="0"><p class="tree_item branch"><a href="#pages">Site pages</a></p></li></ul></li></ul></div>
<div class="block block_settings"><h2 class="card-title">Administration</h2><ul class="block_tree list" role="tree"><li role="treeitem" aria-expanded="true" tabindex="0"><p class="tree_item branch"><a href="#admin">Site administration</a></p>
<ul role="group"><li role="treeitem" tabindex="0"><p class="tree_item hasicon"><a href="#notifications"><i class="icon">⚙</i><span class="item-content-wrap">Notifications</span></a></p></li>
<li role="treeitem" aria-expanded="false" tabindex="0"><p class="tree_item branch"><a href="#courses">Courses with a long unbroken label LongLongLongLong</a></p></li></ul></li></ul></div></div>
<script>
window.calls = 0; document.getElementById('arrow').onclick = function() {window.calls++;let input=document.getElementById('combo');
input.focus();input.setAttribute('aria-expanded','true');document.getElementById('suggestions').hidden=false};
document.querySelector('[role=option]').onclick = function(){document.querySelector('.form-autocomplete-selection').textContent=this.textContent; document.getElementById('suggestions').hidden=true;document.getElementById('combo').setAttribute('aria-expanded','false')};
document.querySelectorAll('.block_tree [aria-expanded] > p').forEach(p=>p.onclick=e=>{e.preventDefault();let item=p.parentNode;item.setAttribute('aria-expanded',item.getAttribute('aria-expanded')==='true'?'false':'true');window.calls++});
</script></body></html>`;
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
try {
    const page = await browser.newPage();
    for (const width of [320, 390, 768, 1280]) for (const dark of [false,true]) {
        await page.setViewportSize({width,height:900});
        await page.setContent(markup);
        if (dark) await page.evaluate(() => document.documentElement.dataset.bsTheme='dark');
        const select = page.locator('#type'), input = page.locator('#combo'), arrow = page.locator('#arrow');
        const styles = await page.evaluate(() => {
            const props=['height','fontSize','fontWeight','lineHeight','borderRadius','borderColor','backgroundColor','color'];
            const a=getComputedStyle(document.querySelector('#type')), b=getComputedStyle(document.querySelector('#combo'));
            return Object.fromEntries(props.map(p=>[p,[a[p],b[p]]]));
        });
        for (const [name, [a,b]] of Object.entries(styles)) assert.equal(a,b, `${name} should match at ${width}, dark=${dark}`);
        const sbox=await select.boundingBox(), ibox=await input.boundingBox(), abox=await arrow.boundingBox();
        assert(Math.abs(sbox.height-ibox.height)<1, 'same control height');
        assert(abox.x>=ibox.x && abox.x+abox.width<=ibox.x+ibox.width+1, 'clickable arrow stays inside input');
        assert(ibox.x+ibox.width<=width+1, `input fits viewport ${width}`);
        assert.equal(await arrow.evaluate(el=>getComputedStyle(el).fontSize),'0px', 'hide triangle without removing handler');
        // _arrows.scss vẽ chevron bằng MASK, không bằng background-image
        // (`-webkit-mask`/`mask: url("data:image/svg...")`, để mask lấy màu từ currentColor nên tự
        // theo chế độ sáng/tối). Assert background-image vì thế luôn 'none' kể từ commit e09952d67.
        const chevron = await arrow.evaluate(el => {
            const s = getComputedStyle(el, '::after');
            return `${s.maskImage || ''} ${s.webkitMaskImage || ''}`;
        });
        assert.match(chevron, /svg/, 'render chevron (SVG mask trên ::after)');
        await arrow.click(); assert.equal(await input.getAttribute('aria-expanded'),'true');
        await page.getByRole('option',{name:'Option one'}).click();
        assert.equal(await page.locator('.form-autocomplete-selection').textContent(),'Option one');
        await input.fill('Category name'); assert.equal(await input.inputValue(),'Category name');
        assert.equal(await input.evaluate(el => getComputedStyle(el).borderColor), dark ? 'rgb(168, 201, 235)' : 'rgb(0, 75, 135)',
            'focused combobox has the same theme accent');
        await select.selectOption({label:'Other'}); assert.equal(await select.inputValue(),'Other');
        await page.locator('.block_navigation .tree_item.branch').first().click();
        assert.equal(await page.locator('.block_navigation [role=treeitem]').first().getAttribute('aria-expanded'),'false');
        const link=page.locator('a[href="#courses"]');
        assert((await link.boundingBox()).x < width, 'long tree label remains visible');
        assert.equal(await page.evaluate(()=>window.calls),2);
    }
    await page.setViewportSize({width:390,height:900}); await page.setContent(markup);
    await page.locator('#combo').focus(); await page.keyboard.type('Test');
    assert.equal(await page.locator('#combo').inputValue(),'Test');
    await page.evaluate(()=>document.querySelector('#combo').disabled=true);
    assert.equal(await page.locator('#combo').evaluate(el=>getComputedStyle(el).cursor),'not-allowed');
    await page.evaluate(()=>document.body.classList.add('dir-rtl'));
    const rtl=await page.locator('#arrow').boundingBox(), input=await page.locator('#combo').boundingBox();
    assert(Math.abs(rtl.x-input.x)<2,'RTL arrow remains on the left and clickable');
    console.log('PASS: datafilter select/combobox parity, mouse/keyboard targets, RTL, dark, responsive tree');
} finally { await browser.close(); }
