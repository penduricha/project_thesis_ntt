// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.

/**
 * Hàm tiện ích dùng chung (dịch chuỗi, debounce, chuyển HTML đã lọc thành chữ thường...).
 *
 * @module     local_nttchat/util
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import type {Translate} from './types';

/** Ảnh đại diện mặc định của Moodle: hiện chữ cái đầu thay vì ảnh người mờ. */
export const DEFAULT_AVATAR = /\/u\/f[123](?:[?#]|$)|\/user\/pix\.php\/\d+\/f[123]\.|[?&]d=mm/;

/** Tạo hàm dịch từ bảng chuỗi (thay {$a}). */
export const makeTranslate = (strings: Record<string, string>): Translate => (key, a) => {
    const raw = strings[key] || key;
    return a === undefined ? raw : raw.replace('{$a}', String(a));
};

export const debounce = <A extends unknown[]>(fn: (...args: A) => void, wait: number) => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const wrapped = (...args: A) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => fn(...args), wait);
    };
    wrapped.cancel = () => clearTimeout(timeout);
    return wrapped;
};

/** Chữ thường một dòng từ HTML đã lọc (DOMParser không chạy script, không tải tài nguyên). */
export const plain = (html: string | null | undefined): string => {
    if (!html) {
        return '';
    }
    const doc = new DOMParser().parseFromString(String(html), 'text/html');
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
};

export const escapeHtml = (text: string): string => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const initials = (name: string): string => {
    const words = String(name || '?').trim().split(/\s+/).filter(Boolean);
    const first = words[0] ? Array.from(words[0])[0] : '?';
    const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : '';
    return (first + last).toUpperCase();
};

export const hue = (seed: string): number => {
    let hash = 0;
    String(seed).split('').forEach((ch) => {
        hash = (hash * 31 + ch.charCodeAt(0)) % 360;
    });
    return hash;
};

/** Định dạng thời gian theo ngôn ngữ của trang. */
export class Clock {
    private readonly locale: string | undefined;

    constructor(locale: string | undefined, private readonly t: Translate) {
        this.locale = locale;
    }

    private fmt(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
        try {
            return new Intl.DateTimeFormat(this.locale, options);
        } catch (e) {
            return new Intl.DateTimeFormat(undefined, options);
        }
    }

    private static startOfDay(date: Date): number {
        return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    }

    /** Giờ:phút từ giây Unix. */
    clock(ts: number): string {
        return this.fmt({hour: '2-digit', minute: '2-digit'}).format(new Date(ts * 1000));
    }

    /** Mốc ngắn cho danh sách: giờ nếu hôm nay, "Hôm qua", thứ trong tuần, hoặc ngày/tháng. */
    shortTime(ts: number): string {
        if (!ts) {
            return '';
        }
        const date = new Date(ts * 1000);
        const days = Math.round((Clock.startOfDay(new Date()) - Clock.startOfDay(date)) / 86400000);
        if (days <= 0) {
            return this.clock(ts);
        }
        if (days === 1) {
            return this.t('chatyesterday');
        }
        if (days < 7) {
            return this.fmt({weekday: 'short'}).format(date);
        }
        return this.fmt({day: '2-digit', month: '2-digit'}).format(date);
    }

    /** Nhãn ngày cho đường kẻ phân cách. */
    dayLabel(ts: number): string {
        const date = new Date(ts * 1000);
        const days = Math.round((Clock.startOfDay(new Date()) - Clock.startOfDay(date)) / 86400000);
        if (days <= 0) {
            return this.t('chattoday');
        }
        if (days === 1) {
            return this.t('chatyesterday');
        }
        const sameYear = date.getFullYear() === new Date().getFullYear();
        return this.fmt({weekday: 'long', day: 'numeric', month: 'long', year: sameYear ? undefined : 'numeric'}).format(date);
    }

    static sameDay(a: number, b: number): boolean {
        return Clock.startOfDay(new Date(a * 1000)) === Clock.startOfDay(new Date(b * 1000));
    }
}
