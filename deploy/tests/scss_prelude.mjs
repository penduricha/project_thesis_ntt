// Preamble SCSS dùng chung cho các browser fixture.
//
// Vì SAO CẦN FILE NÀY: các fixture biên dịch từng partial của theme bằng sass.compileString với
// một đoạn khai báo viết tay. Mỗi lần theme dọn dẹp SCSS (tách _arrows.scss ở e09952d67, chuyển hình
// học drawer sang _layout-shell.scss, thêm @include media-breakpoint-up(md) vào _profile.scss ở
// cc0a95c63) là fixture nào không biết mà vỡ — và fixture vỡ thì job `browser-fixtures` đỏ trên MỌI
// nhánh, mất luôn giá trị của 20 kiểm tra còn lại. Đoạn preamble dưới mô phỏng đúng phần Bootstrap
// mà Moodle cung cấp khi biên dịch thật, nên fixture chỉ cần lo chuyện của nó.
//
// KHÔNG thay thế việc build SCSS thật của Moodle (theme/boost/style/moodle.css + pre/post.scss);
// fixture vẫn là phép thử tổng hợp, không phải bằng chứng trên trang Moodle chạy thật.
export const BP = 'xs:0, sm:576px, md:768px, lg:992px, xl:1200px, xxl:1400px';

export const MEDIA_STUBS = `
// Ngưỡng Bootstrap 5.3 (giá trị mặc định, không đổi trong pre.scss của theme).
@function ntt-bp($name) {
    @if $name == xs { @return 0; }
    @if $name == sm { @return 576px; }
    @if $name == md { @return 768px; }
    @if $name == lg { @return 992px; }
    @if $name == xl { @return 1200px; }
    @return 1400px;
}
@mixin media-breakpoint-up($name) {
    @media (min-width: ntt-bp($name)) { @content; }
}
@mixin media-breakpoint-down($name) {
    $value: ntt-bp($name);
    @if $value == 0 { @content; } @else { @media (max-width: $value - 0.02px) { @content; } }
}
@mixin media-breakpoint-between($lower, $upper) {
    @media (min-width: ntt-bp($lower)) and (max-width: ntt-bp($upper) - 0.02px) { @content; }
}
@mixin transition($value...) { transition: $value; }
`;

/**
 * Đọc biến `!default` từ pre.scss để fixture không chép tay con số của theme.
 * Trả về chuỗi khai báo SCSS, ví dụ "$navbar-height: 60px; $drawer-right-width: 345px;".
 */
export function preScssVars(preSource, names, fallbacks = {}) {
    const out = [];
    for (const name of names) {
        const match = new RegExp(`\\$${name}:\\s*([^;]+)!default`).exec(preSource);
        if (match) {
            out.push(`$${name}: ${match[1].trim()};`);
        } else if (name in fallbacks) {
            out.push(`$${name}: ${fallbacks[name]};`);
        } else {
            throw new Error(`pre.scss không khai báo $${name} (và fixture không có fallback)`);
        }
    }
    return out.join(' ');
}
