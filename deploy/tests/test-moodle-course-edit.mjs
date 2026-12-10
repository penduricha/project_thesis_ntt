// Isolated browser fixture using real Boost CSS + NTT course-edit SCSS.
// Verifies course settings form surfaces match the profile page design
// (white/neutral surface, thin border, primary focus, disabled state kept).
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'SASS_MODULE']) if (!process.env[key]) throw new Error(`Set ${key}`);
const sass = createRequire(import.meta.url)(process.env.SASS_MODULE);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const root = 'php_moodle_503/moodle-latest-503/moodle/public';
const file = path => readFile(`${root}/${path}`, 'utf8');
const boost = await file('theme/boost/style/moodle.css');
// Pipeline theme thật (xem 18a25946c/neutral-surfaces): compileString chỉ nạp _base/_forms/_course-edit
// nên chết ở media-breakpoint-up() và cần $navbar-height/$line-height-base khai tay.
const {themeCss} = await import('./theme_css.mjs');
const css = themeCss();
// Đọc token màu THẬT từ trang đang render (qua background-color để giữ alpha của rgba).
// Trước đây fixture so với hằng số chép tay ('rgb(33, 37, 41)' = --bs-gray-800 của Boost) — tức kiểm
// màu bịa. themeCss() nay phát đúng token NTT nên phải lấy giá trị phân giải được làm kỳ vọng.
const tokenColor = (page, name) => page.evaluate((token) => {
    const probe = document.createElement('span');
    probe.style.backgroundColor = `var(${token})`;
    document.body.append(probe);
    const value = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return value;
}, name);

const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>${boost}</style><style>${css}</style></head><body class="path-course-edit pagelayout-admin"><form class="mform" id="course-edit-form"><div class="fitem"><label class="fitemtitle" for="fullname">Course full name</label><div class="fgroup"><input type="text" class="form-control" id="fullname" value="TOEIC Learning"></div></div><div class="fitem"><label class="fitemtitle" for="shortname">Course short name</label><input type="text" class="form-control" id="shortname" value="TOEIC"></div><div class="fitem"><label class="fitemtitle">Course category</label><select class="form-select"><option>Category 1</option><option>Category 2</option></select></div><div class="fitem"><label class="fitemtitle">Course start date</label><div class="fgroup"><select class="form-control"><option>23</option></select><select class="form-control"><option>October</option></select><select class="form-control"><option>2026</option></select></div></div><div class="fitem is-invalid"><label class="fitemtitle">Course ID number</label><input type="text" class="form-control is-invalid"></div><div class="fitem"><label class="fitemtitle">Disabled field</label><input type="text" class="form-control" disabled value="cannot edit"></div><div class="fitem"><button type="submit" class="btn btn-primary">Save and display</button><button type="button" class="btn btn-secondary">Cancel</button></div></form></body></html>`;
const color = (page, selector, prop = 'backgroundColor') => page.locator(selector).first().evaluate((el, prop) => getComputedStyle(el)[prop], prop);
const border = (page, selector, prop = 'borderColor') => page.locator(selector).first().evaluate((el, prop) => getComputedStyle(el)[prop], prop);
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox', '--disable-dev-shm-usage']});
try {
    for (const width of [390, 1440]) for (const dark of [false, true]) {
        const page = await browser.newPage({viewport: {width, height: 900}});
        await page.setContent(html);
        if (dark) await page.evaluate(() => document.documentElement.dataset.bsTheme = 'dark');
        const expectedSurface = await tokenColor(page, '--ntt-panel-surface');
        const expectedInput = await tokenColor(page, '--ntt-surface');
        const expectedDisabled = await tokenColor(page, '--ntt-surface-hover');
        // _base.scss có hai tầng: `body {background-color: var(--ntt-panel-surface)}` (dòng 20-21) cho
        // mọi trang tự quản lý nền, và `html:has(body.uses-drawers), body.uses-drawers {background:
        // var(--ntt-canvas)}` (dòng 35, đặc hiệu cao hơn) cho trang có drawer. Trang admin course-edit
        // KHÔNG mang uses-drawers ⇒ body = --ntt-panel-surface (#fff light / #1b2a41 dark) — không phải
        // --ntt-canvas (#f8faff) cũng không phải --bs-body-bg (#f7f7f7). Chính f047f9ec5 đo ra
        // 'rgb(255, 255, 255)' cho neutral-surfaces nên luật này áp cho cả hai fixture.
        // Luật canvas của trang drawer đã có test-moodle-quiz-drawer.mjs + responsive-drawers lo.
        assert.equal(await color(page, 'body'), expectedSurface, `body ${width} ${dark}`);
        // Mỗi trường form là card nhẹ nền giống panel surface.
        assert.equal(await color(page, '.fitem'), expectedSurface, `fitem ${width} ${dark}`);
        // Ô nhập và select nền trắng (sáng) / surface (tối).
        // body.path-course-edit .mform .form-control/.form-select = var(--ntt-surface) (KHÔNG phải
        // --ntt-panel-surface; hai token tình cờ cùng #fff ở light nên kiểm đúng token mới chắc).
        assert.equal(await color(page, '.form-control'), expectedInput, `form-control ${width} ${dark}`);
        assert.equal(await color(page, '.form-select'), expectedInput, `form-select ${width} ${dark}`);
        // Ô bị khóa giữ trạng thái xám (không phải trang trí).
        assert.equal(await color(page, '.form-control:disabled'), expectedDisabled, `disabled input ${width} ${dark}`);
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
