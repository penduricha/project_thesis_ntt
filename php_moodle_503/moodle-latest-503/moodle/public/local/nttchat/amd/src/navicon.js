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
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Biểu tượng tin nhắn ở thanh trên mở thẳng trang chat toàn màn hình thay vì ngăn kéo tin nhắn của Moodle.
 *
 * Bắt sự kiện bấm ở pha "capture" nên chạy trước mã của lõi; ngăn kéo của lõi vẫn còn nguyên và vẫn được mở khi người dùng
 * bấm vào một thông báo tin nhắn (xem realtime.js) hoặc khi quản trị tắt tuỳ chọn này trong cài đặt plugin.
 *
 * @module     local_nttchat/navicon
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const TOGGLE = 'a[id^="message-drawer-toggle-"]';

let bound = false;

/**
 * @param {Object} options
 * @param {String} options.url Địa chỉ trang chat.
 */
export const init = ({url}) => {
    if (bound || !url) {
        return;
    }
    bound = true;
    document.addEventListener('click', (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
            return;
        }
        const toggle = event.target instanceof Element ? event.target.closest(TOGGLE) : null;
        if (!toggle) {
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!document.querySelector('[data-region="nttchat-app"]')) {
            window.location.assign(url);
        }
    }, true);
};
