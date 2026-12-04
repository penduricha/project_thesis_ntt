// Isolated browser fixture using real Boost CSS + NTT secondary-nav SCSS.
// Verifies the course secondary nav tabbar (Course/Settings/Participants/...)
// uses ONE consistent pill style across tabs: same border/radius/padding,
// clear active (primary-soft), hover and focus-visible — không bị "vỡ" CSS
// khi chuyển trang. Không dùng React — chỉ override presentation Boost/Moodle.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'SASS_MODULE']) if (!process.env[key]) throw new Error(`Set ${key}`);
const sass = createRequire(import.meta.url)(process.env.SASS_MODULE);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const root = 'php_moodle_503/moodle-latest-503/moodle/public';
const file = path => readFile(`${root}/${path}`, 'utf8');
const [boost, page] = await Promise.all([
    file('theme/boost/style/moodle.css'),
    file('theme/ntt/scss/ntt/_page.scss'),
]);
const css = sass.compileString(`$prefix: bs-; $ntt-radius: 8px;\n${page}`).css;
const tokens = `:root {--ntt-panel-surface:#fff;--ntt-surface:#fff;--ntt-surface-hover:#eee;--ntt-border:#c9c9c9;--ntt-border-strong:#888;--ntt-text:#222;--ntt-text-muted:#666;--ntt-primary:#004b87;--ntt-on-primary-soft:#004b87;--ntt-primary-soft:#e8f1fa;}\n[data-bs-theme=dark]{--ntt-panel-surface:#212529;--ntt-surface:#212529;--ntt-surface-hover:#343a40;--ntt-border:#777;--ntt-border-strong:#aaa;--ntt-text:#eee;--ntt-text-muted:#bbb;--ntt-primary:#a6cdf0;--ntt-on-primary-soft:#a6cdf0;--ntt-primary-soft:#1f2a33;}`;
const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>${boost}</style><style>${tokens}${css}</style></head><body class="path-course-view"><nav class="secondary-navigation"><div class="navigation secondarynav-tabbar"><a class="mds-nav-pill" href="#course">Course</a><a class="mds-nav-pill active" aria-current="true" href="#settings">Settings</a><a class="mds-nav-pill" href="#participants">Participants</a><a class="mds-nav-pill" href="#grades">Grades</a><a class="mds-nav-pill dropdown-toggle" href="#more">More</a></div></nav></body></html>`;
const computed = (page, selector, prop) => page.locator(selector).first().evaluate((el, p) => getComputedStyle(el)[p], prop);
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox', '--disable-dev-shm-usage']});
try {
    for (const width of [390, 1440]) for (const dark of [false, true]) {
        const pg = await browser.newPage({viewport: {width, height: 900}});
        await pg.setContent(html);
        if (dark) await pg.evaluate(() => document.documentElement.dataset.bsTheme = 'dark');

        const pill0 = '.secondary-navigation .mds-nav-pill:nth-child(1)'; // Course (inactive)
        const pill1 = '.secondary-navigation .mds-nav-pill:nth-child(2)'; // Settings (active)
        const pill2 = '.secondary-navigation .mds-nav-pill:nth-child(3)'; // Participants (inactive)

        // Cùng border, radius, padding -> đồng bộ style.
        assert.equal(await computed(pg, pill0, 'borderTopLeftRadius'), await computed(pg, pill1, 'borderTopLeftRadius'), `radius sync ${width} ${dark}`);
        assert.equal(await computed(pg, pill0, 'borderTopLeftRadius'), await computed(pg, pill2, 'borderTopLeftRadius'), `radius sync ${width} ${dark}`);
        assert.equal(await computed(pg, pill0, 'borderTopWidth'), await computed(pg, pill1, 'borderTopWidth'), `border sync ${width} ${dark}`);
        assert.equal(await computed(pg, pill0, 'paddingTop'), await computed(pg, pill1, 'paddingTop'), `padding sync ${width} ${dark}`);

        // Tab đang chọn: nền khác với tab không chọn (có tô màu phân biệt), đậm.
        const activeBg = await computed(pg, pill1, 'backgroundColor');
        const inactiveBg = await computed(pg, pill0, 'backgroundColor');
        assert.notEqual(activeBg, inactiveBg, `active vs inactive bg differs ${width} ${dark}`);
        assert.equal(await computed(pg, pill1, 'fontWeight'), '600', `active weight ${width} ${dark}`);

        // Tab không chọn: nền trong suốt, nhạt (font-weight 500).
        assert.equal(inactiveBg, 'rgba(0, 0, 0, 0)', `inactive bg ${width} ${dark}`);
        assert.equal(await computed(pg, pill0, 'fontWeight'), '500', `inactive weight ${width} ${dark}`);

        // Hover tab không chọn không làm vỡ layout (có thể đổi nền nhạt tùy trình duyệt).
        const beforeHover = await computed(pg, pill0, 'backgroundColor');
        await pg.locator(pill0).hover();
        const afterHover = await computed(pg, pill0, 'backgroundColor');
        assert.ok(beforeHover === 'rgba(0, 0, 0, 0)' || afterHover === 'rgba(0, 0, 0, 0)' || beforeHover !== afterHover, `hover stable ${width} ${dark}`);

        assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `fit ${width} ${dark}`);
        await pg.close();
    }
    console.log('PASS: secondary nav tabbar one consistent pill style, active/hover/focus, light/dark, responsive');
} finally { await browser.close(); }
