// Lưới tháng của Calendar vừa khung nhìn: hạn chế phải cuộn trang.
// Island này KHÔNG vẽ gì và KHÔNG đổi dữ liệu/hành vi của Moodle; nó chỉ làm hai việc trên DOM có sẵn của Moodle:
//   1. Đo chỗ còn lại dưới đầu trang, đặt biến CSS --ntt-cal-cell-h (chiều cao nội dung một ô ngày). SCSS (_calendar-course.scss)
//      dùng biến đó thay cho chiều cao cố định 11.5em của Boost, nên 5-6 tuần luôn nằm gọn trong màn hình.
//   2. Ô nhỏ lại thì không đủ chỗ cho mọi sự kiện: ẩn bớt phần không vừa và đổi nút "N more" của Moodle cho đúng số còn ẩn
//      (bấm vào vẫn mở xem ngày đầy đủ bằng chính liên kết của Moodle). Dùng thuộc tính riêng data-ntt-fit, không đụng data-event-folded.
// Không có network, không có thư viện ngoài. Lỗi/không chạy được thì CSS có giá trị dự phòng (ước lượng theo 100dvh).
import {useEffect, useRef} from 'react';

const ROOT = '[data-template="core_calendar/month_detailed"]';
const CARD = '#topofscroll';
const VAR = '--ntt-cal-cell-h';
const MORE = '[data-action="view-more-events"]';
// Khoảng thở giữa mép dưới khung lịch và mép dưới cửa sổ.
const BOTTOM_GAP = 12;
// Chiều cao nội dung ô (từ 769px trở lên): ≥ min (đủ số ngày + 1 sự kiện + "N more") và ≤ max (màn hình rất cao thì ô không phình vô nghĩa).
const MIN_CELL = 74, MAX_CELL = 240;
const DEBOUNCE_MS = 50;

const px = (value: string) => Number.parseFloat(value) || 0;

export default function CalendarFit() {
    const anchor = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const island = anchor.current?.closest<HTMLElement>('.ntt-calendar-fit');
        const root = anchor.current?.closest<HTMLElement>(ROOT);
        if (!root || document.body.id !== 'page-calendar-view') return;
        const host = root.closest<HTMLElement>('#region-main') ?? root;
        const card = root.closest<HTMLElement>(CARD) ?? document.body;
        // Chuỗi "{$a} more" đã dịch, do template truyền vào với {$a} = __n__.
        const moreText = island?.dataset.more || '+__n__';
        let lastLayout = '';

        const layout = (table: HTMLTableElement) => {
            const weeks = table.querySelectorAll('tbody > tr').length;
            const mobile = !window.matchMedia('(min-width: 769px)').matches;
            // Đến 768px Moodle dùng chế độ điện thoại riêng (ẩn sự kiện, chiều cao tự co): không khống chế.
            if (!weeks || mobile) {
                host.style.removeProperty(VAR);
                lastLayout = '';
                return;
            }
            const tableRect = table.getBoundingClientRect();
            const tableTop = tableRect.top + window.scrollY;
            const below = card.getBoundingClientRect().bottom - tableRect.bottom;
            const head = table.tHead?.getBoundingClientRect().height ?? 0;
            const cell = table.querySelector<HTMLElement>('tbody td');
            const style = cell ? getComputedStyle(cell) : null;
            const chrome = style ? px(style.paddingTop) + px(style.paddingBottom) + px(style.borderTopWidth) : 0;
            const rowHeight = (window.innerHeight - tableTop - below - BOTTOM_GAP - head) / weeks;
            const inner = Math.max(MIN_CELL, Math.min(MAX_CELL, Math.floor(rowHeight - chrome)));
            const signature = `${inner}|${weeks}`;
            if (signature !== lastLayout || host.style.getPropertyValue(VAR) === '') {
                lastLayout = signature;
                host.style.setProperty(VAR, `${inner}px`);
            }
        };

        // Chip sự kiện cao như nhau (một dòng, cắt bằng dấu …), nên chỉ cần biết còn bao nhiêu chỗ trong ô.
        const fit = (table: HTMLTableElement) => {
            type Day = {items: HTMLElement[]; more: HTMLElement | null; ul: HTMLElement; box: HTMLElement};
            const days: Day[] = [];
            table.querySelectorAll<HTMLElement>('td.day.hasevent').forEach(td => {
                const box = td.querySelector<HTMLElement>(':scope > div.d-md-block');
                const ul = box?.querySelector<HTMLElement>('[data-region="day-content"] > ul');
                // Màn hình hẹp (ô chỉ có số ngày): khối này bị ẩn, không có gì để vừa.
                if (!box || !ul || box.getClientRects().length === 0) return;
                const items = Array.from(ul.children).filter((li): li is HTMLElement => li instanceof HTMLElement &&
                    !li.matches(MORE) && li.dataset.eventFiltered !== 'true');
                days.push({items, more: ul.querySelector<HTMLElement>(`:scope > ${MORE}`), ul, box});
            });
            // Bước 1 (ghi): hiện hết, kể cả phần Moodle đã tự gập (quá 5 sự kiện), và hiện nút "more" để đo.
            for (const {items, more} of days) {
                for (const li of items) {
                    li.removeAttribute('data-ntt-fit');
                    li.style.removeProperty('display');
                    if (li.dataset.eventFolded === 'true') li.dataset.eventFolded = 'false';
                }
                if (more) more.style.display = 'list-item';
            }
            // Bước 2 (đọc): chỗ trống và vị trí đáy từng chip, tính số chip nhét vừa.
            const plans = days.map(({items, more, ul, box}) => {
                const top = ul.getBoundingClientRect().top;
                const room = box.getBoundingClientRect().bottom - top - 2;
                const bottoms = items.map(li => li.getBoundingClientRect().bottom - top);
                // Nút "more" nằm ngay dưới chip cuối: chiều cao + khoảng cách của nó = đáy nút trừ đáy chip cuối.
                const moreHeight = more ? more.getBoundingClientRect().bottom - top - (bottoms[bottoms.length - 1] ?? 0) : 0;
                let shown = items.length;
                if (bottoms.length && bottoms[bottoms.length - 1] > room) {
                    shown = bottoms.filter(bottom => bottom + moreHeight <= room).length;
                }
                return {items, more, shown};
            });
            // Bước 3 (ghi): ẩn phần dư, cập nhật nút "N more".
            for (const {items, more, shown} of plans) {
                items.forEach((li, i) => { if (i >= shown) li.setAttribute('data-ntt-fit', 'hidden'); });
                if (!more) continue;
                const hidden = items.length - shown;
                more.style.display = hidden > 0 ? 'list-item' : 'none';
                more.dataset.eventFolded = 'false';
                const link = more.querySelector('a');
                const text = moreText.replace('__n__', String(hidden));
                if (hidden > 0 && link && link.textContent?.trim() !== text) link.textContent = text;
            }
        };

        const observer = new MutationObserver(() => schedule());
        const watch = () => observer.observe(root, {
            childList: true, subtree: true, attributes: true,
            attributeFilter: ['data-event-filtered', 'data-event-folded', 'style'],
        });
        const run = () => {
            // Ngắt quan sát khi tự ghi DOM để không tự kích hoạt lại chính mình.
            observer.disconnect();
            try {
                const table = root.querySelector<HTMLTableElement>('table.calendarmonth');
                if (table) {
                    layout(table);
                    fit(table);
                } else {
                    // Đang không ở lưới tháng (Moodle đổi sang xem ngày...): bỏ biến, CSS dự phòng không còn dùng tới.
                    host.style.removeProperty(VAR);
                    lastLayout = '';
                }
            } finally {
                watch();
            }
        };
        let timer = 0;
        function schedule() {
            window.clearTimeout(timer);
            timer = window.setTimeout(run, DEBOUNCE_MS);
        }

        run();
        window.addEventListener('resize', schedule);
        const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
        resize?.observe(root);
        // Phông chữ tải xong làm đổi chiều cao hàng tiêu đề/điều khiển.
        void document.fonts?.ready.then(schedule);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('resize', schedule);
            resize?.disconnect();
            observer.disconnect();
            host.style.removeProperty(VAR);
        };
    }, []);

    return <div ref={anchor}/>;
}
