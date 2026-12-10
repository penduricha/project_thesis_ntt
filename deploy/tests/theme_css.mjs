// Biên dịch CSS của theme ĐÚNG như cách Moodle render, để fixture không còn phải giả lập Bootstrap.
//
// Trước đây mỗi fixture tự khai vài biến Bootstrap + tự chọn vài partial SCSS rồi biên dịch.
// System sai ở đó: theme refactor một lần là fixture kiểm một bộ CSS mà trang thật không phát ra
// (đã xảy ra với _arrows.scss, _layout-shell.scss, media-breakpoint trong _profile.scss, và
// _grader.scss cần _mixins.scss). Lần sai gần nhất còn dẫn tới một kết luận SAI của người viết test:
// nhìn file theme/boost/style/moodle.css (315px) rồi kết luận theme NTT che 30px nội dung, trong khi
// pre.scss đặt $drawer-right-width: 345px TRƯỚC preset nên mọi rule của Boost — gồm cả lề trang —
// đều ra 345px. Bài học: không suy hành vi của trang từ từng mảnh CSS chép tay.
//
// Pipeline thật, lấy từ chính code của theme (không phải phỏng đoán):
//   lib/classes/output/theme_config.php:1274-1281  prepend pre.scss -> set file SCSS chính -> append extra
//   theme/ntt/lib.php:35-41  phần SCSS chính = preset/default.scss của Boost + ntt/scss/post.scss
//   theme/ntt/lib.php:50-54  pre.scss (chỉ MỘT lần, đứng trước Bootstrap)
// => pre.scss, preset Boost (Bootstrap + toàn bộ SCSS Moodle), post.scss, extra.scss (nếu có).
//
// Moodle chứa Bootstrap/FontAwesome SCSS ở lib/bundles/, nhưng bản snapshot trong repo không có
// (chỉ có CSS đã biên dịch của Boost) -> CI cài bootstrap@5.3.8 và @fortawesome/fontawesome-free@6.7.2
// rồi trỏ vào qua biến môi trường.
//
//   SASS_MODULE      module sass (bắt buộc, giống các fixture khác)
//   BOOTSTRAP_SCSS   đường dẫn tới bootstrap.scss        (mặc định: tìm qua node_modules/CWD)
//   FONTAWESOME_SCSS đường dẫn tới thư mục scss của FA   (mặc định: tìm qua node_modules/CWD)
import {createRequire} from 'node:module';
import {mkdtempSync, writeFileSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const publicRoot = resolve('php_moodle_503/moodle-latest-503/moodle/public');

const locate = (candidates, label) => {
    for (const candidate of candidates) if (candidate && existsSync(candidate)) return candidate;
    throw new Error(`Không tìm thấy ${label}. Cài gói và đặt biến môi trường tương ứng `
        + `(npm install --no-save bootstrap@5.3.8 @fortawesome/fontawesome-free@6.7.2). Đã thử: `
        + candidates.filter(Boolean).join(', '));
};

// node_modules của job CI nằm ở RUNNER_TEMP nên tìm qua NODE_PATH, không giả định CWD có package.json.
const fromNodePath = (relative) => {
    const dirs = [resolve(process.cwd(), 'node_modules'),
        ...(process.env.NODE_PATH || '').split(':').filter(Boolean).map(entry => resolve(entry, 'node_modules'))];
    return locate(dirs.map(dir => join(dir, relative)), relative);
};

const bootstrapDir = process.env.BOOTSTRAP_SCSS ?? fromNodePath('bootstrap/scss');
const fontawesomeDir = process.env.FONTAWESOME_SCSS ?? fromNodePath('@fortawesome/fontawesome-free/scss');
// FONTAWESOME_SCSS có thể trỏ thẳng file bootstrap.scss của Moodle: chuẩn hoá về thư mục scss.
const faScss = fontawesomeDir.endsWith('.scss') ? resolve(fontawesomeDir, '..') : fontawesomeDir;

const sass = createRequire(import.meta.url)(process.env.SASS_MODULE ?? 'sass');

const workdir = mkdtempSync(join(tmpdir(), 'ntt-theme-css-'));
// Moodle's fontawesome bundle exposes the FA variables/functions that lib/templates SCSS uses.
writeFileSync(join(workdir, 'fontawesome.scss'),
    `@import "${join(faScss, '_variables.scss')}";\n` + `@import "${join(faScss, '_functions.scss')}";\n`);
const bootstrapScss = bootstrapDir.endsWith('.scss') ? resolve(bootstrapDir, '..') : bootstrapDir;

const importer = {
    findFileUrl(url) {
        if (url.includes('bootstrap/scss/bootstrap')) return pathToFileURL(join(bootstrapScss, 'bootstrap.scss'));
        if (url.includes('bundles/fontawesome')) return pathToFileURL(join(workdir, 'fontawesome.scss'));
        return null;
    },
};

const entry = join(workdir, 'entry.scss');
const extra = resolve(publicRoot, 'theme/ntt/scss/extra.scss');
writeFileSync(entry, [
    `@import "${resolve(publicRoot, 'theme/ntt/scss/pre.scss')}";`,
    `@import "${resolve(publicRoot, 'theme/boost/scss/preset/default.scss')}";`,
    `@import "${resolve(publicRoot, 'theme/ntt/scss/post.scss')}";`,
    // theme_ntt_get_extra_scss(): chỉ nối thêm nếu file tồn tại và đọc được.
    ...(existsSync(extra) ? [`@import "${extra}";`] : []),
].join('\n'));

export const themeRoot = publicRoot;
export const themeCss = () => sass.compile(entry, {
    importers: [importer],
    loadPaths: [`${publicRoot}/theme/boost/scss`],
    logger: {warn() {}},
    quietDeps: true,
}).css;
