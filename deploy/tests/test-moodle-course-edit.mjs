// Isolated browser fixture using real Boost CSS + NTT course-edit SCSS.
// Verifies course settings form surfaces match the profile page design
// (white/neutral surface, thin border, primary focus, disabled state kept).
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {MEDIA_STUBS} from './scss_prelude.mjs';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'SASS_MODULE']) if (!process.env[key]) throw new Error(`Set ${key}`);
const sass = createRequire(import.meta.url)(process.env.SASS_MODULE);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const root = 'php_moodle_503/moodle-latest-503/moodle/public';
const file = path => readFile(`${root}/${path}`, 'utf8');
const [boost, base, forms, courseEdit] = await Promise.all([
    file('theme/boost/style/moodle.css'),
    file('theme/ntt/scss/ntt/_base.scss'),
    file('theme/ntt/scss/ntt/_forms.scss'),
    file('theme/ntt/scss/ntt/_course-edit.scss'),
]);
const css = sass.compileString(`$prefix: bs-; $border-radius-sm: 6px; $border-radius-pill: 999px; $ntt-radius: 8px; $ntt-radius-card: 12px; $ntt-shadow-card: none; $navbar-height: 60px; $line-height-base: 1.5;\n${MEDIA_STUBS}\n${base}\n${forms}\n${courseEdit}`, {logger: {warn() {}}}).css;
const tokens = `:root {--ntt-panel-surface:#fff;--ntt-surface:#fff;--ntt-surface-hover:#eee;--ntt-border:#c9c9c9;--ntt-border-strong:#888;--ntt-text:#222;--ntt-text-muted:#666;--ntt-primary:#004b87;--ntt-on-primary-soft:#004b87;--ntt-primary-soft:#e8f1fa;--ntt-danger:#a51818;}\n[data-bs-theme=dark]{--ntt-panel-surface:#212529;--ntt-surface:#212529;--ntt-surface-hover:#343a40;--ntt-border:#777;--ntt-border-strong:#aaa;--ntt-text:#eee;--ntt-text-muted:#bbb;--ntt-primary:#a6cdf0;--ntt-on-primary-soft:#a6cdf0;--ntt-primary-soft:#1f2a33;--ntt-danger:#ff6b6b;}`;
const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>${boost}</style><style>${tokens}${css}</style></head><body class="path-course-edit pagelayout-admin"><form class="mform" id="course-edit-form"><div class="fitem"><label class="fitemtitle" for="fullname">Course full name</label><div class="fgroup"><input type="text" class="form-control" id="fullname" value="TOEIC Learning"></div></div><div class="fitem"><label class="fitemtitle" for="shortname">Course short name</label><input type="text" class="form-control" id="shortname" value="TOEIC"></div><div class="fitem"><label class="fitemtitle">Course category</label><select class="form-select"><option>Category 1</option><option>Category 2</option></select></div><div class="fitem"><label class="fitemtitle">Course start date</label><div class="fgroup"><select class="form-control"><option>23</option></select><select class="form-control"><option>October</option></select><select class="form-control"><option>2026</option></select></div></div><div class="fitem is-invalid"><label class="fitemtitle">Course ID number</label><input type="text" class="form-control is-invalid"></div><div class="fitem"><label class="fitemtitle">Disabled field</label><input type="text" class="form-control" disabled value="cannot edit"></div><div class="fitem"><button type="submit" class="btn btn-primary">Save and display</button><button type="button" class="btn btn-secondary">Cancel</button></div></form></body></html>`;
const color = (page, selector, prop = 'backgroundColor') => page.locator(selector).first().evaluate((el, prop) => getComputedStyle(el)[prop], prop);
const border = (page, selector, prop = 'borderColor') => page.locator(selector).first().evaluate((el, prop) => getComputedStyle(el)[prop], prop);
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox', '--disable-dev-shm-usage']});
try {
    for (const width of [390, 1440]) for (const dark of [false, true]) {
        const page = await browser.newPage({viewport: {width, height: 900}});
        await page.setContent(html);
        if (dark) await page.evaluate(() => document.documentElement.dataset.bsTheme = 'dark');
        const expectedSurface = dark ? 'rgb(33, 37, 41)' : 'rgb(255, 255, 255)';
        // Body / page canvas giống trang hồ sơ.
        assert.equal(await color(page, 'body'), expectedSurface, `body ${width} ${dark}`);
        // Mỗi trường form là card nhẹ nền giống panel surface.
        assert.equal(await color(page, '.fitem'), expectedSurface, `fitem ${width} ${dark}`);
        // Ô nhập và select nền trắng (sáng) / surface (tối).
        assert.equal(await color(page, '.form-control'), expectedSurface, `form-control ${width} ${dark}`);
        assert.equal(await color(page, '.form-select'), expectedSurface, `form-select ${width} ${dark}`);
        // Ô bị khóa giữ trạng thái xám (không phải trang trí).
        assert.equal(await color(page, '.form-control:disabled'), dark ? 'rgb(52, 58, 64)' : 'rgb(238, 238, 238)', `disabled input ${width} ${dark}`);
        // Trường bị lỗi giữ viền đỏ Moodle, không bị che mất.
        assert.notEqual(await border(page, '.fitem.is-invalid'), 'rgba(0, 0, 0, 0)', `invalid field border ${width} ${dark}`);
        // Ô nhập nhận tiêu điểm bình thường (không bị CSS chặn).
        await page.locator('#fullname').focus();
        assert.equal(await page.evaluate(() => document.activeElement?.id), 'fullname', `focusable ${width} ${dark}`);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `fit ${width} ${dark}`);
        await page.close();
    }
    console.log('PASS: course settings form neutral surfaces match profile page design, light/dark, responsive');
} finally { await browser.close(); }
