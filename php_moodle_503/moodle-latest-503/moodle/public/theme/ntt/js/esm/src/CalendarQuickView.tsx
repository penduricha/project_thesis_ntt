// Optional overview only: Moodle retains ownership of its calendar, data and actions.
// React DayPicker (MIT), date-fns (MIT). No network calls or event mutations.
import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {DayPicker} from 'react-day-picker';
import {enUS, vi} from 'date-fns/locale';

type Month = {year: number; month: number; weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6; eventDays: number[]; today?: number};

function readMonth(root: HTMLElement): Month | null {
    const wrapper = root.querySelector<HTMLElement>('.calendarwrapper[data-view="month"]');
    const table = wrapper?.querySelector<HTMLTableElement>('table.calendarmonth');
    const year = Number(wrapper?.dataset.year), month = Number(wrapper?.dataset.month);
    if (!table || !Number.isInteger(year) || year < 1900 || year > 2100 || month < 1 || month > 12) return null;
    const days = Array.from(table.querySelectorAll<HTMLElement>('td[data-region="day"]'));
    const expectedDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (days.length !== expectedDays) return null;
    const first = days[0], firstColumn = Array.from(first.parentElement!.children).indexOf(first);
    const weekStartsOn = ((new Date(Date.UTC(year, month - 1, 1)).getUTCDay() - firstColumn + 7) % 7) as Month['weekStartsOn'];
    // Avoid rendering a Gregorian date picker for Moodle's non-Gregorian calendar plugins.
    const stamp = Number(first.dataset.dayTimestamp) * 1000;
    if (!Number.isFinite(stamp) || Math.abs(stamp - Date.UTC(year, month - 1, 1)) > 86400000) return null;
    if (!days.every((day, i) => Number(day.dataset.day) === i + 1 &&
        Array.from(day.parentElement!.children).indexOf(day) === (firstColumn + i) % 7)) return null;
    const hasVisibleEvent = (day: HTMLElement) => {
        if (!day.classList.contains('hasevent')) return false;
        const items = Array.from(day.querySelectorAll<HTMLElement>('li[data-region="event-item"]'));
        // Moodle retains folded events in the DOM; only its event filter excludes them.
        return items.some(item => item.dataset.eventFiltered !== 'true') ||
            Boolean(day.querySelector('li.events-underway')) || items.length === 0;
    };
    const today = days.find(day => day.classList.contains('today'));
    return {year, month, weekStartsOn, eventDays: days.filter(hasVisibleEvent).map(d => Number(d.dataset.day)),
        today: today ? Number(today.dataset.day) : undefined};
}

const ROOT = '[data-template="core_calendar/month_detailed"]';
const PANEL_ID = 'ntt-calendar-quick-panel';

export default function CalendarQuickView() {
    const anchor = useRef<HTMLDivElement>(null);
    const slotEl = useRef<HTMLElement | null>(null);
    const [month, setMonth] = useState<Month | null>(null);
    const [open, setOpen] = useState(false);
    // Ô chứa nút nằm TRONG dải điều khiển của Moodle (cùng hàng với Month, All courses, New event) để thẳng hàng, cùng chiều cao.
    // Nút được vẽ bằng portal; bảng chọn ngày vẫn nằm ở đây (dưới dải điều khiển). Không tìm thấy dải điều khiển thì nút ở lại chỗ cũ.
    const [slot, setSlot] = useState<HTMLElement | null>(null);
    useEffect(() => {
        const root = anchor.current?.closest<HTMLElement>(ROOT);
        const header = root?.querySelector<HTMLElement>(':scope > .header.d-flex');
        if (!header) return;
        const el = document.createElement('div');
        el.className = 'ntt-calendar-quick-slot';
        // Đứng ngay trước nút "New event" (nút chính); không có thì cuối dải.
        const place = () => {
            if (el.parentElement !== header) header.insertBefore(el, header.querySelector(':scope > .btn-primary'));
        };
        place();
        slotEl.current = el;
        setSlot(el);
        const keep = new MutationObserver(place);
        keep.observe(header, {childList: true});
        return () => { keep.disconnect(); el.remove(); slotEl.current = null; };
    }, []);
    useEffect(() => {
        const root = anchor.current?.closest<HTMLElement>(ROOT);
        if (!root || document.body.id !== 'page-calendar-view') return;
        const update = () => setMonth(readMonth(root));
        // Bỏ qua thay đổi do chính island gây ra (chèn ô vào dải điều khiển, vẽ nút trong ô, mở bảng chọn ngày).
        const own = (r: MutationRecord) => Boolean(anchor.current?.contains(r.target) || slotEl.current?.contains(r.target) ||
            (r.type === 'childList' && [...r.addedNodes, ...r.removedNodes].every(n => n === slotEl.current)));
        const observer = new MutationObserver(records => {
            if (records.some(r => !own(r))) update();
        });
        observer.observe(root, {childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-month', 'data-year', 'data-event-filtered']});
        update();
        return () => observer.disconnect();
    }, []);
    if (!month) return <div ref={anchor}/>;
    const island = anchor.current?.closest<HTMLElement>('.ntt-calendar-island');
    const title = island?.dataset.title || 'Month overview';
    const hint = island?.dataset.hint || '';
    const toggle = island?.dataset.toggle || title;
    const locale = document.documentElement.lang.toLowerCase().startsWith('vi') ? vi : enUS;
    // Moodle determines today using the user's timezone, which may differ from the browser.
    const today = month.today ? new Date(month.year, month.month - 1, month.today) : new Date(0);
    if (!month.today) today.setFullYear(1, 0, 1);
    const choose = (date: Date) => {
        const root = anchor.current?.closest<HTMLElement>('[data-template="core_calendar/month_detailed"]');
        const cell = root?.querySelector<HTMLElement>(`.calendarwrapper td[data-region="day"][data-day="${date.getDate()}"]`);
        if (!cell) return;
        const link = cell.querySelector<HTMLElement>('a[data-action="view-day-link"]');
        const target = link || cell;
        if (!link) target.setAttribute('tabindex', '-1');
        target.scrollIntoView({block: 'center', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
        target.focus({preventScroll: true});
    };
    const toggleButton = <button className="btn btn-outline-primary" type="button" aria-expanded={open}
        aria-controls={open ? PANEL_ID : undefined} aria-label={toggle} onClick={() => setOpen(!open)}>{title}</button>;
    return <div ref={anchor} className="ntt-calendar-quick">
        {slot ? createPortal(toggleButton, slot) : toggleButton}
        {open && <div className="ntt-calendar-quick-panel" id={PANEL_ID}>
            <p>{hint}</p>
            <DayPicker month={new Date(month.year, month.month - 1, 1)} today={today} disableNavigation locale={locale}
                weekStartsOn={month.weekStartsOn} onDayClick={choose}
                modifiers={{hasEvent: month.eventDays.map(d => new Date(month.year, month.month - 1, d))}}
                modifiersClassNames={{hasEvent: 'ntt-calendar-has-event'}} />
        </div>}
    </div>;
}
