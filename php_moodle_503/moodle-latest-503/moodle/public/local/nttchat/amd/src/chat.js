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
 * Trang chat toàn màn hình kiểu ứng dụng nhắn tin.
 *
 * Dữ liệu đi qua web service của core_message (cùng tin nhắn với ngăn kéo tin nhắn của Moodle, giữ nguyên kiểm tra quyền
 * và chặn người dùng của lõi). Cập nhật tức thì nhờ sự kiện WebSocket (local_nttchat/socket); khi WebSocket không nối được
 * thì trang tự làm mới vài giây một lần, nên chat không bao giờ "đứng".
 *
 * @module     local_nttchat/chat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Ajax from 'core/ajax';
import Notification from 'core/notification';
import {getStrings} from 'core/str';
import * as Socket from 'local_nttchat/socket';
import {refreshUnread} from 'local_nttchat/realtime';

const PAGE_SIZE = 30;
const TYPING_SHOW_MS = 4500;
const TYPING_SEND_MS = 3000;
const SEARCH_DELAY = 280;
const SEARCH_MIN = 2;
const FALLBACK_POLL_MS = 7000;
const CLUSTER_SECONDS = 300;
const NEAR_BOTTOM = 140;

/** Loại hội thoại của core_message. */
const TYPE_DIRECT = 1;
const TYPE_GROUP = 2;
const TYPE_SELF = 3;

/** Ảnh đại diện mặc định của Moodle: hiện chữ cái đầu thay vì ảnh người mờ. */
const DEFAULT_AVATAR = /\/u\/f[123](?:[?#]|$)|\/user\/pix\.php\/\d+\/f[123]\.|[?&]d=mm/;

const STRING_KEYS = [
    'chatsearchplaceholder', 'chatnewchat', 'chatnewgroup', 'chatnoconversations', 'chatnomatches', 'chatplaceholder',
    'chattyping', 'chattypingmany', 'chatonline', 'chatlive', 'chatreconnecting', 'chatdelayed', 'chatpolling', 'chatloadolder',
    'chatnomessages', 'chatsendfailed', 'chatsendreason', 'chatunknownsenderror', 'chatsendnotallowed',
    'chattoday', 'chatyesterday', 'chatstartchat', 'chatyou', 'chatpicker',
    'chatpickerempty', 'chatloaderror', 'chatretry', 'chatgroupdetails', 'chatdetails', 'chatsend', 'chatback',
    'membercount', 'members', 'owner', 'courseroom', 'courseroomhelp', 'courseroomreadonly', 'groupname',
    'groupnameplaceholder', 'creategroup', 'cancel', 'save', 'add', 'remove', 'leavegroup', 'leaveconfirm', 'deletegroup',
    'deleteconfirm', 'removeconfirm', 'searchmembers', 'searchplaceholder', 'nosearchresults', 'selectedmembers',
    'nomembersselected', 'newgroup', 'chatconversationmuted',
];

const ICON = {
    close: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" ' +
        'stroke-width="2" stroke-linecap="round" d="M6 6l12 12M18 6 6 18"/></svg>',
    group: '<svg viewBox="0 0 24 24" width="55%" height="55%" aria-hidden="true"><path fill="none" stroke="currentColor" ' +
        'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 ' +
        '4 0 1 0 0-8 4 4 0 0 0 0 8ZM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></svg>',
};

/** @type {Object} */
let S = {};
let root = null;
let userId = 0;
let locale;
let wsEnabled = false;

/** @type {Map<Number,Object>} id hội thoại => hội thoại. */
const convs = new Map();
/** @type {Map<Number,Object>} id người dùng => {id, fullname, image}. */
const people = new Map();
/** @type {Map<Number,Object>} id hội thoại => {items: [], more: bool, loaded: bool}. */
const threads = new Map();
/** @type {Map<String,Object>} "cid:uid" => {name, timer}. */
const typing = new Map();

let activeId = 0;
let tab = 'all';
let filterText = '';
let listLoading = false;
let listAgain = false;
let tempSeq = 0;
const sendQueue = new Map(); // cid -> Promise (hàng đợi gửi tin theo hội thoại).
let lastTypingSent = 0;
let fallbackTimer = null;
let hiddenAt = 0;

// ---------------------------------------------------------------------------------------------------------------------
// Tiện ích.
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Dựng phần tử DOM (an toàn: chữ luôn qua textContent).
 *
 * @param {String} tag
 * @param {Object} attrs class, dataset, on* và các thuộc tính thường.
 * @param {...(Node|String|null|false)} children
 * @returns {HTMLElement}
 */
const h = (tag, attrs = {}, ...children) => {
    const el = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([key, value]) => {
        if (value === null || value === undefined || value === false) {
            return;
        }
        if (key === 'class') {
            el.className = value;
        } else if (key === 'dataset') {
            Object.entries(value).forEach(([k, v]) => {
                el.dataset[k] = v;
            });
        } else if (key.startsWith('on') && typeof value === 'function') {
            el.addEventListener(key.slice(2), value);
        } else {
            el.setAttribute(key, value === true ? '' : value);
        }
    });
    children.flat().forEach((child) => {
        if (child === null || child === undefined || child === false) {
            return;
        }
        el.append(child instanceof Node ? child : document.createTextNode(String(child)));
    });
    return el;
};

/**
 * @param {String} key
 * @param {*} a Giá trị thay cho {$a}.
 * @returns {String}
 */
const t = (key, a) => {
    const raw = S[key] || key;
    return a === undefined ? raw : raw.replace('{$a}', String(a));
};

/**
 * @param {Function} fn
 * @param {Number} wait
 * @returns {Function}
 */
const debounce = (fn, wait) => {
    let timer = null;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), wait);
    };
};

/**
 * @param {String} html HTML đã được Moodle lọc.
 * @returns {String} Chữ thường (một dòng).
 */
const plain = (html) => {
    if (!html) {
        return '';
    }
    // DOMParser không chạy script và không tải tài nguyên, khác với gán innerHTML cho phần tử rời.
    const doc = new DOMParser().parseFromString(String(html), 'text/html');
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
};

/**
 * @param {String} text
 * @returns {String}
 */
const escapeHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const call = (methodname, args = {}, background = false) => Ajax.call([{methodname, args}], true, true, background)[0];

const fmt = (options) => {
    try {
        return new Intl.DateTimeFormat(locale, options);
    } catch (e) {
        return new Intl.DateTimeFormat(undefined, options);
    }
};

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/**
 * @param {Number} ts Giây Unix.
 * @returns {String} Giờ:phút.
 */
const clock = (ts) => fmt({hour: '2-digit', minute: '2-digit'}).format(new Date(ts * 1000));

/**
 * Mốc thời gian ngắn cho danh sách: giờ nếu hôm nay, "Hôm qua", thứ trong tuần, hoặc ngày/tháng.
 *
 * @param {Number} ts
 * @returns {String}
 */
const shortTime = (ts) => {
    if (!ts) {
        return '';
    }
    const date = new Date(ts * 1000);
    const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86400000);
    if (days <= 0) {
        return clock(ts);
    }
    if (days === 1) {
        return t('chatyesterday');
    }
    if (days < 7) {
        return fmt({weekday: 'short'}).format(date);
    }
    return fmt({day: '2-digit', month: '2-digit'}).format(date);
};

/**
 * @param {Number} ts
 * @returns {String} Nhãn ngày cho đường kẻ phân cách.
 */
const dayLabel = (ts) => {
    const date = new Date(ts * 1000);
    const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86400000);
    if (days <= 0) {
        return t('chattoday');
    }
    if (days === 1) {
        return t('chatyesterday');
    }
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return fmt({weekday: 'long', day: 'numeric', month: 'long', year: sameYear ? undefined : 'numeric'}).format(date);
};

const sameDay = (a, b) => startOfDay(new Date(a * 1000)) === startOfDay(new Date(b * 1000));

/**
 * @param {String} name
 * @returns {String} Chữ cái đầu của họ và tên (ví dụ "Trần Bình" -> "TB").
 */
const initials = (name) => {
    const words = String(name || '?').trim().split(/\s+/).filter(Boolean);
    const first = words[0] ? Array.from(words[0])[0] : '?';
    const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : '';
    return (first + last).toUpperCase();
};

const hue = (seed) => {
    let hash = 0;
    String(seed).split('').forEach((ch) => {
        hash = (hash * 31 + ch.charCodeAt(0)) % 360;
    });
    return hash;
};

/**
 * Ảnh đại diện tròn: ảnh thật nếu có, không thì chữ cái đầu trên nền màu theo tên (cũng là phương án khi ảnh lỗi).
 *
 * @param {String} name
 * @param {String|null} url
 * @param {String} size s | m | l
 * @param {Boolean} group Là nhóm: dùng biểu tượng nhiều người thay chữ cái.
 * @returns {HTMLElement}
 */
const avatar = (name, url, size = 'm', group = false) => {
    const el = h('span', {class: `nttchat-avatar nttchat-avatar--${size}`, 'aria-hidden': 'true'});
    el.style.setProperty('--h', hue(name));
    const fallback = () => {
        el.textContent = '';
        if (group) {
            el.insertAdjacentHTML('beforeend', ICON.group);
        } else {
            el.textContent = initials(name);
        }
    };
    if (url && !DEFAULT_AVATAR.test(url)) {
        const img = h('img', {src: url, alt: '', loading: 'lazy'});
        img.addEventListener('error', fallback, {once: true});
        el.append(img);
    } else {
        fallback();
    }
    return el;
};

const $ = (selector, scope = root) => scope.querySelector(selector);

const rememberPerson = (user) => {
    if (user && user.id) {
        const known = people.get(user.id) || {};
        people.set(user.id, {
            id: user.id,
            fullname: user.fullname || known.fullname || '',
            image: user.profileimageurlsmall || user.profileimageurl || known.image || '',
        });
    }
};

// ---------------------------------------------------------------------------------------------------------------------
// Dữ liệu hội thoại.
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Chuẩn hoá một hội thoại từ core_message_get_conversations.
 *
 * @param {Object} c
 * @returns {Object}
 */
const fromCore = (c) => {
    (c.members || []).forEach(rememberPerson);
    const other = c.type === TYPE_DIRECT ? (c.members || []).find((m) => m.id !== userId) || (c.members || [])[0] : null;
    const last = c.messages && c.messages[0];
    return {
        id: c.id,
        type: c.type,
        name: c.name || (other ? other.fullname : ''),
        image: c.type === TYPE_DIRECT ? (other ? other.profileimageurlsmall || other.profileimageurl : '') : (c.imageurl || ''),
        otherId: other ? other.id : 0,
        online: Boolean(other && other.isonline),
        unread: Number(c.unreadcount) || 0,
        muted: Boolean(c.ismuted),
        membercount: Number(c.membercount) || 0,
        canSend: c.cansendmessagetoconversation === undefined ? null : Boolean(c.cansendmessagetoconversation),
        last: last ? {id: last.id, from: last.useridfrom, text: plain(last.text), time: last.timecreated} : null,
        activity: last ? last.timecreated : 0,
        draft: false,
    };
};

/**
 * Hội thoại của plugin chưa có tin nào (phòng khoá học, nhóm mới tạo) không có trong danh sách của lõi: dựng từ get_groups.
 *
 * @param {Object} g
 * @returns {Object}
 */
const fromGroup = (g) => {
    (g.members || []).forEach(rememberPerson);
    return {
        id: g.id,
        type: TYPE_GROUP,
        name: g.name,
        image: '',
        otherId: 0,
        online: false,
        unread: 0,
        muted: false,
        membercount: g.membercount,
        canSend: null,
        last: null,
        activity: g.timemodified || 0,
        draft: true,
    };
};

const sortedConversations = () => [...convs.values()].sort((a, b) => (b.activity - a.activity) || (b.id - a.id));

/**
 * Tải danh sách hội thoại (lõi + nhóm của plugin chưa có tin). Giữ lại hội thoại đang mở dù chưa có tin.
 *
 * @param {Boolean} silent Không hiện trạng thái đang tải.
 */
const loadList = async(silent = false) => {
    if (listLoading) {
        listAgain = true;
        return;
    }
    listLoading = true;
    const state = $('[data-region="list-state"]');
    if (!silent && convs.size === 0) {
        state.textContent = '';
        state.classList.add('is-loading');
    }
    try {
        const [core, groups] = await Promise.all([
            call('core_message_get_conversations', {userid: userId, limitfrom: 0, limitnum: 100, mergeself: false}, silent),
            call('local_nttchat_get_groups', {}, silent).catch(() => ({groups: []})),
        ]);
        const fresh = new Map();
        // Hội thoại với chính mình ("không gian cá nhân" của Moodle) không thuộc chat đơn / nhóm nên bỏ qua.
        core.conversations.filter((c) => c.type !== TYPE_SELF).forEach((c) => fresh.set(c.id, fromCore(c)));
        groups.groups.forEach((g) => {
            if (!fresh.has(g.id)) {
                fresh.set(g.id, fromGroup(g));
            } else {
                fresh.get(g.id).membercount = g.membercount;
            }
        });
        const keep = convs.get(activeId);
        const previousPermission = keep?.canSend;
        if (keep && !fresh.has(activeId) && keep.draft) {
            fresh.set(activeId, keep);
        }
        // Giữ số chưa đọc bằng 0 cho hội thoại đang xem (ta đã đánh dấu đã đọc, máy chủ có thể chưa kịp).
        if (fresh.has(activeId) && isViewing()) {
            fresh.get(activeId).unread = 0;
        }
        convs.clear();
        fresh.forEach((c, id) => convs.set(id, c));
        state.classList.remove('is-loading');
        state.textContent = '';
        renderList();
        if (activeId) {
            renderHeader();
            updateSendState();
            if (convs.get(activeId)?.canSend !== previousPermission && thread(activeId).loaded) {
                renderMessages();
            }
        }
    } catch (error) {
        state.classList.remove('is-loading');
        if (!silent || convs.size === 0) {
            state.textContent = '';
            state.append(
                h('span', {}, t('chatloaderror')), ' ',
                h('button', {type: 'button', class: 'btn btn-link p-0', onclick: () => loadList()}, t('chatretry'))
            );
        }
    } finally {
        listLoading = false;
        if (listAgain) {
            listAgain = false;
            loadList(true);
        }
    }
};

const thread = (id) => {
    if (!threads.has(id)) {
        threads.set(id, {items: [], more: true, loaded: false});
    }
    return threads.get(id);
};

/**
 * @param {Object} m Tin từ core_message.
 * @returns {Object}
 */
const messageFromCore = (m) => ({id: m.id, from: m.useridfrom, html: m.text, time: m.timecreated, state: 'sent'});

/**
 * Gộp tin vào luồng (bỏ trùng theo id, sắp theo thời gian). Tin đang gửi (tạm) luôn ở cuối.
 *
 * @param {Number} cid
 * @param {Object[]} list
 * @returns {Boolean} Có thêm tin mới không.
 */
const mergeMessages = (cid, list) => {
    const th = thread(cid);
    const have = new Set(th.items.filter((m) => m.state !== 'sending' && m.state !== 'failed').map((m) => m.id));
    let added = false;
    list.forEach((m) => {
        if (!have.has(m.id)) {
            have.add(m.id);
            th.items.push(m);
            added = true;
        }
    });
    if (added) {
        th.items.sort((a, b) => {
            const pa = a.state === 'sending' || a.state === 'failed' ? 1 : 0;
            const pb = b.state === 'sending' || b.state === 'failed' ? 1 : 0;
            return (pa - pb) || (a.time - b.time) || ((a.id || 0) - (b.id || 0));
        });
    }
    return added;
};

/**
 * Tải trang tin mới nhất (hoặc trang cũ hơn).
 *
 * @param {Number} cid
 * @param {Boolean} older Tải các tin cũ hơn những tin đã có.
 * @returns {Promise<Boolean>} Có thêm tin không.
 */
const fetchMessages = async(cid, older = false) => {
    const th = thread(cid);
    const loadedFromServer = th.items.filter((m) => m.state === 'sent').length;
    const result = await call('core_message_get_conversation_messages', {
        currentuserid: userId,
        convid: cid,
        limitfrom: older ? loadedFromServer : 0,
        limitnum: PAGE_SIZE,
        newest: true,
    }, !older);
    (result.members || []).forEach(rememberPerson);
    const list = result.messages.map(messageFromCore).reverse();
    if (list.length < PAGE_SIZE && (older || !th.loaded)) {
        th.more = false;
    }
    th.loaded = true;
    return mergeMessages(cid, list);
};

// ---------------------------------------------------------------------------------------------------------------------
// Vẽ danh sách hội thoại.
// ---------------------------------------------------------------------------------------------------------------------

const isViewing = () => !document.hidden && document.hasFocus();

/**
 * Dòng "đang gõ" của một hội thoại, hoặc chuỗi rỗng.
 *
 * @param {Number} cid
 * @returns {String}
 */
const typingText = (cid) => {
    const names = [];
    typing.forEach((value, key) => {
        if (key.startsWith(`${cid}:`)) {
            names.push(value.name);
        }
    });
    if (names.length === 0) {
        return '';
    }
    return names.length === 1 ? t('chattyping', names[0].split(/\s+/)[0]) : t('chattypingmany');
};

const previewText = (c) => {
    if (!c.last) {
        return c.type === TYPE_GROUP && c.membercount ? t('membercount', c.membercount) : '';
    }
    let prefix = '';
    if (c.last.from === userId) {
        prefix = `${t('chatyou')}: `;
    } else if (c.type === TYPE_GROUP && people.has(c.last.from)) {
        prefix = `${people.get(c.last.from).fullname.split(/\s+/).pop()}: `;
    }
    return prefix + c.last.text;
};

const matchesFilter = (c) => {
    if (tab === 'direct' && c.type !== TYPE_DIRECT) {
        return false;
    }
    if (tab === 'groups' && c.type !== TYPE_GROUP) {
        return false;
    }
    return filterText === '' || c.name.toLowerCase().includes(filterText);
};

const buildItem = (c) => {
    const isTyping = typingText(c.id) !== '';
    const classes = ['nttchat-item'];
    if (c.id === activeId) {
        classes.push('is-active');
    }
    if (c.unread > 0) {
        classes.push('is-unread');
    }
    const photo = avatar(c.name, c.image, 'm', c.type === TYPE_GROUP);
    if (c.type === TYPE_DIRECT && c.online) {
        photo.append(h('i', {class: 'nttchat-presence', title: t('chatonline')}));
    }
    return h('li', {}, h('button', {type: 'button', class: classes.join(' '), dataset: {id: c.id}},
        photo,
        h('span', {class: 'nttchat-item__body'},
            h('span', {class: 'nttchat-item__top'},
                h('strong', {class: 'nttchat-item__name'}, c.name),
                h('time', {class: 'nttchat-item__time'}, shortTime(c.last ? c.last.time : 0))
            ),
            h('span', {class: 'nttchat-item__bottom'},
                h('span', {class: `nttchat-item__preview${isTyping ? ' is-typing' : ''}`},
                    isTyping ? typingText(c.id) : previewText(c)),
                c.unread > 0
                    ? h('span', {class: `nttchat-badge${c.muted ? ' is-muted' : ''}`},
                        c.unread > 99 ? '99+' : c.unread)
                    : null
            )
        )
    ));
};

const renderList = () => {
    const list = $('[data-region="list"]');
    const state = $('[data-region="list-state"]');
    const visible = sortedConversations().filter(matchesFilter);
    list.replaceChildren(...visible.map(buildItem));
    if (visible.length === 0 && !listLoading) {
        state.textContent = convs.size === 0 ? t('chatnoconversations') : t('chatnomatches');
    } else if (!state.classList.contains('is-loading')) {
        state.textContent = '';
    }
};

// ---------------------------------------------------------------------------------------------------------------------
// Khung chat.
// ---------------------------------------------------------------------------------------------------------------------

const renderHeader = () => {
    const c = convs.get(activeId);
    if (!c) {
        return;
    }
    $('[data-region="conv-avatar"]').replaceWith(
        Object.assign(avatar(c.name, c.image, 'm', c.type === TYPE_GROUP), {})
    );
    $('.nttchat-conv__head .nttchat-avatar').dataset.region = 'conv-avatar';
    $('[data-region="conv-name"]').textContent = c.name;
    const sub = $('[data-region="conv-sub"]');
    const typingLine = typingText(c.id);
    sub.classList.toggle('is-typing', typingLine !== '');
    sub.classList.toggle('is-online', typingLine === '' && c.type === TYPE_DIRECT && c.online);
    if (typingLine) {
        sub.textContent = typingLine;
    } else if (c.type === TYPE_DIRECT) {
        sub.textContent = c.online ? t('chatonline') : '';
    } else {
        sub.textContent = c.membercount ? t('membercount', c.membercount) : '';
    }
};

/**
 * Dựng một dòng tin nhắn, có xét tin liền trước / liền sau để gộp cụm và chèn nhãn ngày.
 *
 * @param {Object} m
 * @param {Object|undefined} prev
 * @param {Object|undefined} next
 * @param {Object} c Hội thoại.
 * @returns {HTMLElement}
 */
const buildMessage = (m, prev, next, c) => {
    const mine = m.from === userId;
    const joinsPrev = Boolean(prev && prev.from === m.from && sameDay(prev.time, m.time) && (m.time - prev.time) < CLUSTER_SECONDS);
    const joinsNext = Boolean(next && next.from === m.from && sameDay(next.time, m.time) && (next.time - m.time) < CLUSTER_SECONDS);
    const showDay = !prev || !sameDay(prev.time, m.time);
    const person = people.get(m.from) || {fullname: '', image: ''};
    const classes = ['nttchat-msg', mine ? 'is-mine' : 'is-theirs'];
    if (!joinsPrev) {
        classes.push('is-first');
    }
    if (!joinsNext) {
        classes.push('is-last');
    }
    if (m.state === 'sending') {
        classes.push('is-sending');
    }
    if (m.state === 'failed') {
        classes.push('is-failed');
    }
    const bubble = h('div', {class: 'nttchat-bubble'});
    bubble.innerHTML = m.html; // HTML do Moodle đã lọc (format_text), giống ngăn kéo tin nhắn của lõi.
    let foot = null;
    if (m.state === 'failed') {
        foot = h('div', {role: 'status'},
            h('div', {class: 'nttchat-msg__error'}, t('chatsendreason', m.error || t('chatunknownsenderror'))),
            h('button', {type: 'button', class: 'nttchat-msg__retry', disabled: c.canSend === false,
                dataset: {action: 'retry', temp: m.temp}}, t('chatsendfailed'))
        );
    } else if (!joinsNext) {
        foot = h('span', {class: 'nttchat-msg__time'}, clock(m.time));
    }
    const showAvatar = !mine && c.type === TYPE_GROUP;
    if (showAvatar) {
        classes.push('has-avatar');
    }
    // Dòng giờ / "gửi lại" nằm NGOÀI hàng [avatar | bong bóng] để avatar căn đáy theo bong bóng chứ không theo dòng giờ.
    return h('div', {class: classes.join(' '), dataset: {id: m.id || m.temp}},
        showDay ? h('div', {class: 'nttchat-day'}, h('span', {}, dayLabel(m.time))) : null,
        h('div', {class: 'nttchat-msg__row'},
            showAvatar ? (joinsNext ? h('span', {class: 'nttchat-avatar nttchat-avatar--s is-gap'}) :
                avatar(person.fullname, person.image, 's')) : null,
            h('div', {class: 'nttchat-msg__col'},
                showAvatar && !joinsPrev ? h('span', {class: 'nttchat-msg__who'}, person.fullname) : null,
                bubble
            )
        ),
        foot ? h('div', {class: 'nttchat-msg__foot'}, foot) : null
    );
};

const messagesEl = () => $('[data-region="messages"]');

const atBottom = () => {
    const el = messagesEl();
    return el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM;
};

const scrollToBottom = () => {
    const el = messagesEl();
    el.scrollTop = el.scrollHeight;
    $('[data-region="conv"] [data-action="jump"]').hidden = true;
};

/**
 * Vẽ lại toàn bộ tin của hội thoại đang mở. Giữ nguyên vị trí cuộn: dính đáy nếu đang ở đáy, nếu không giữ tin đang nhìn.
 *
 * @param {Object} options anchor: 'bottom' | 'keep'
 */
const renderMessages = (options = {}) => {
    const c = convs.get(activeId);
    const el = messagesEl();
    if (!c) {
        return;
    }
    const th = thread(activeId);
    const stick = options.anchor === 'bottom' || atBottom();
    const before = el.scrollHeight - el.scrollTop;
    const nodes = [];
    if (th.more && th.items.length > 0) {
        nodes.push(h('button', {type: 'button', class: 'nttchat-older', dataset: {action: 'older'}}, t('chatloadolder')));
    }
    if (th.loaded && th.items.length === 0) {
        nodes.push(h('div', {class: 'nttchat-hello'}, t('chatnomessages')));
    }
    th.items.forEach((m, i) => nodes.push(buildMessage(m, th.items[i - 1], th.items[i + 1], c)));
    el.replaceChildren(...nodes);
    if (stick) {
        scrollToBottom();
    } else {
        el.scrollTop = el.scrollHeight - before;
    }
};

/**
 * Thêm tin vào cuối khung đang mở mà không vẽ lại cả khung: chỉ dựng lại tin liền trước (đổi trạng thái "cuối cụm") và tin mới.
 *
 * @param {Object} m Tin đã nằm trong thread.
 */
const appendMessageNode = (m) => {
    const th = thread(activeId);
    const c = convs.get(activeId);
    const el = messagesEl();
    const index = th.items.indexOf(m);
    if (index !== th.items.length - 1 || !c) {
        renderMessages();
        return;
    }
    const stick = atBottom() || m.from === userId;
    const hello = el.querySelector('.nttchat-hello');
    if (hello) {
        hello.remove();
    }
    const prev = th.items[index - 1];
    if (prev) {
        const old = el.querySelector(`.nttchat-msg[data-id="${prev.id || prev.temp}"]`);
        if (old) {
            old.replaceWith(buildMessage(prev, th.items[index - 2], m, c));
        }
    }
    el.append(buildMessage(m, prev, undefined, c));
    if (stick) {
        scrollToBottom();
    } else {
        $('[data-region="conv"] [data-action="jump"]').hidden = false;
    }
};

const markRead = async(cid) => {
    const c = convs.get(cid);
    if (!c || c.unread === 0 || !isViewing()) {
        return;
    }
    c.unread = 0;
    renderList();
    try {
        await call('core_message_mark_all_conversation_messages_as_read', {userid: userId, conversationid: cid}, true);
        refreshUnread(userId);
    } catch (error) {
        // Không quan trọng: lần mở sau sẽ thử lại.
    }
};

const setView = (view) => {
    root.dataset.view = view;
};

const setUrl = (cid) => {
    try {
        const url = new URL(window.location.href);
        if (cid) {
            url.searchParams.set('id', cid);
        } else {
            url.searchParams.delete('id');
        }
        window.history.replaceState(null, '', url.toString());
    } catch (e) {
        // Bỏ qua.
    }
};

/**
 * Mở một hội thoại (nếu là hội thoại mới/rỗng chưa có trong danh sách thì tải trực tiếp từ Moodle).
 *
 * @param {Number} cid
 */
const openConversation = async(cid) => {
    if (!convs.has(cid)) {
        await loadList(true);
        if (!convs.has(cid)) {
            try {
                const raw = await call('core_message_get_conversation', {
                    userid: userId, conversationid: cid, includecontactrequests: false, includeprivacyinfo: false,
                    memberlimit: 10, messagelimit: 1,
                }, true);
                if (raw && raw.id && raw.type !== TYPE_SELF) {
                    const norm = fromCore(raw);
                    if (!raw.messages || raw.messages.length === 0) {
                        norm.activity = Math.floor(Date.now() / 1000);
                        norm.draft = true;
                    }
                    convs.set(norm.id, norm);
                    renderList();
                }
            } catch (error) {
                // Không tìm thấy hoặc không có quyền xem hội thoại.
            }
        }
        if (!convs.has(cid)) {
            return;
        }
    }
    activeId = cid;
    root.dataset.activeConversation = String(cid);
    setUrl(cid);
    closeDetails();
    $('[data-region="empty"]').hidden = true;
    const conv = $('[data-region="conv"]');
    conv.hidden = false;
    setView('conv');
    renderHeader();
    renderList();
    const input = $('[data-region="input"]');
    input.value = '';
    autosize(input);
    updateSendState();
    refreshSendPermission(cid);
    const th = thread(cid);
    messagesEl().replaceChildren();
    try {
        if (!th.loaded) {
            await fetchMessages(cid);
        } else {
            await fetchMessages(cid).catch(() => false);
        }
    } catch (error) {
        if (activeId === cid) {
            messagesEl().replaceChildren(h('div', {class: 'nttchat-hello'}, t('chatloaderror')));
        }
        return;
    }
    if (activeId !== cid) {
        return;
    }
    renderMessages({anchor: 'bottom'});
    markRead(cid);
    if (window.matchMedia('(pointer: fine)').matches) {
        input.focus();
    }
};

const closeConversation = () => {
    activeId = 0;
    root.dataset.activeConversation = '0';
    setUrl(0);
    $('[data-region="conv"]').hidden = true;
    $('[data-region="empty"]').hidden = false;
    closeDetails();
    setView('list');
    renderList();
};

const loadOlder = async() => {
    const cid = activeId;
    const el = messagesEl();
    const before = el.scrollHeight - el.scrollTop;
    const button = $('[data-action="older"]', el);
    if (button) {
        button.disabled = true;
    }
    try {
        await fetchMessages(cid, true);
    } catch (error) {
        Notification.exception(error);
    }
    if (cid === activeId) {
        renderMessages();
        el.scrollTop = el.scrollHeight - before;
    }
};

// ---------------------------------------------------------------------------------------------------------------------
// Gửi tin.
// ---------------------------------------------------------------------------------------------------------------------

const AUTOSIZE_MAX = 140;

const autosize = (input) => {
    input.style.height = 'auto';
    // scrollHeight không tính viền; thiếu phần này ô cao hơn nội dung 1-2px và trình duyệt (nhất là Chrome trên Linux)
    // hiện thanh cuộn có mũi tên ở góc ô.
    const wanted = input.scrollHeight + (input.offsetHeight - input.clientHeight);
    input.style.height = `${Math.min(wanted, AUTOSIZE_MAX)}px`;
    input.style.overflowY = wanted > AUTOSIZE_MAX ? 'auto' : 'hidden';
};

const updateSendState = () => {
    const input = $('[data-region="input"]');
    const denied = convs.get(activeId)?.canSend === false;
    input.disabled = denied;
    $('[data-region="send"]').disabled = denied || input.value.trim() === '';
    $('[data-region="send-permission"]').hidden = !denied;
};

// The list may not include empty conversations. Ask Moodle for the current user's authoritative permission.
const refreshSendPermission = async(cid) => {
    try {
        const result = await call('core_message_get_conversation', {
            userid: userId, conversationid: cid, includecontactrequests: false, includeprivacyinfo: false,
            memberlimit: 1, messagelimit: 1,
        }, true);
        const conv = convs.get(cid);
        if (conv && result.cansendmessagetoconversation !== undefined) {
            const previous = conv.canSend;
            conv.canSend = Boolean(result.cansendmessagetoconversation);
            if (cid === activeId) {
                updateSendState();
                if (previous !== conv.canSend && thread(cid).loaded) {
                    renderMessages();
                }
            }
        }
    } catch (error) {
        // Do not infer permissions on a failed read; the server still validates every send.
    }
};

/**
 * Gửi một tin. Hiện ngay bong bóng "đang gửi", thay bằng tin thật khi máy chủ trả lời; lỗi thì hiện nút gửi lại.
 *
 * @param {Number} cid
 * @param {String} text
 * @param {Object|null} retry Tin lỗi cần gửi lại (dùng lại bong bóng cũ).
 */
const sendText = (cid, text, retry = null) => {
    const th = thread(cid);
    let pending = retry;
    if (!pending) {
        pending = {id: 0, temp: `t${++tempSeq}`, from: userId, html: escapeHtml(text).replace(/\n/g, '<br>'),
            raw: text, time: Math.floor(Date.now() / 1000), state: 'sending'};
        th.items.push(pending);
    } else {
        pending.state = 'sending';
        delete pending.error;
    }
    if (cid === activeId) {
        if (retry) {
            renderMessages();
        } else {
            appendMessageNode(pending);
        }
    }
    // Gửi TUẦN TỰ theo từng hội thoại: nếu bắn song song, máy chủ có thể ghi tin sau trước tin trước và người nhận thấy đảo thứ tự.
    const job = (sendQueue.get(cid) || Promise.resolve()).then(() => deliver(cid, th, pending, text));
    sendQueue.set(cid, job.catch(() => null));
    return job;
};

/**
 * Gửi thật một tin đã hiện bong bóng "đang gửi".
 *
 * @param {Number} cid
 * @param {Object} th Luồng tin của hội thoại.
 * @param {Object} pending Tin tạm.
 * @param {String} text
 */
const deliver = async(cid, th, pending, text) => {
    let real;
    try {
        const sent = await call('core_message_send_messages_to_conversation', {
            conversationid: cid,
            messages: [{text, textformat: 0}],
        });
        real = Array.isArray(sent) ? sent[0] : null;
        if (!real || !real.id) {
            throw new Error(t('chatunknownsenderror'));
        }
    } catch (error) {
        pending.state = 'failed';
        // Server-provided message only, rendered as text (never raw HTML or a debug stack).
        pending.error = typeof error?.message === 'string' ? error.message.replace(/\s+/g, ' ').trim().slice(0, 240) : '';
        if (cid === activeId) {
            renderMessages();
        }
        // The inline status retains the error even if Moodle's exception dialog cannot load.
        return;
    }
    // Do not classify a later rendering failure as a send failure: the server has already created this message.
    const index = th.items.indexOf(pending);
    if (index >= 0) {
        th.items.splice(index, 1);
    }
    mergeMessages(cid, [messageFromCore(real)]);
    const c = convs.get(cid);
    if (c) {
        c.last = {id: real.id, from: userId, text: plain(real.text), time: real.timecreated};
        c.activity = real.timecreated;
        c.draft = false;
    }
    renderList();
    if (cid === activeId) {
        renderMessages({anchor: 'bottom'});
    }
};

const submitComposer = () => {
    const input = $('[data-region="input"]');
    const text = input.value.replace(/\s+$/g, '');
    if (text.trim() === '' || !activeId || convs.get(activeId)?.canSend === false) {
        return;
    }
    input.value = '';
    autosize(input);
    updateSendState();
    sendText(activeId, text);
};

const onInput = (event) => {
    const input = event.target;
    autosize(input);
    updateSendState();
    const now = Date.now();
    if (input.value.trim() !== '' && activeId && now - lastTypingSent > TYPING_SEND_MS && wsEnabled) {
        lastTypingSent = now;
        call('local_nttchat_send_typing', {conversationid: activeId}, true).catch(() => null);
    }
};

const onKeydown = (event) => {
    // Bộ gõ tiếng Việt / CJK: Enter lúc đang ghép chữ là để chốt chữ, không phải để gửi.
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        submitComposer();
    }
};

// ---------------------------------------------------------------------------------------------------------------------
// Sự kiện thời gian thực.
// ---------------------------------------------------------------------------------------------------------------------

const clearTyping = (cid, uid) => {
    const key = `${cid}:${uid}`;
    const entry = typing.get(key);
    if (entry) {
        clearTimeout(entry.timer);
        typing.delete(key);
    }
};

const refreshTypingUi = (cid) => {
    renderList();
    if (cid === activeId) {
        renderHeader();
    }
};

const onTyping = (event) => {
    if (!event.cid || !event.uid || event.uid === userId || !convs.has(event.cid)) {
        return;
    }
    clearTyping(event.cid, event.uid);
    const timer = setTimeout(() => {
        clearTyping(event.cid, event.uid);
        refreshTypingUi(event.cid);
    }, TYPING_SHOW_MS);
    typing.set(`${event.cid}:${event.uid}`, {name: event.name || '', timer});
    if (event.name) {
        rememberPerson({id: event.uid, fullname: event.name});
    }
    refreshTypingUi(event.cid);
};

/**
 * Một tin nhắn mới (của người khác, hoặc của chính mình từ tab / thiết bị khác).
 *
 * @param {Object} e Sự kiện: cid, mid, from, fromname, text (xem trước), html, time, mine, silent.
 */
const onIncoming = async(e) => {
    const cid = Number(e.cid);
    const c = convs.get(cid);
    if (e.fromname) {
        rememberPerson({id: e.from, fullname: e.fromname});
    }
    clearTyping(cid, e.from);
    if (!c) {
        await loadList(true); // Hội thoại mới (người khác vừa nhắn lần đầu / vừa thêm mình vào nhóm).
        return;
    }
    c.last = {id: e.mid, from: e.from, text: e.text, time: e.time};
    c.activity = e.time;
    c.draft = false;
    const viewing = cid === activeId && isViewing();
    if (!e.mine && !viewing) {
        c.unread += 1;
    }
    renderList();

    const th = threads.get(cid);
    if (th && th.loaded) {
        const message = {id: e.mid, from: e.from, html: e.html || '', time: e.time, state: 'sent'};
        let changed = false;
        if (e.mine) {
            // Tin của chính mình từ request vừa gửi đi: nếu có bong bóng "đang gửi" khớp nội dung thì thay luôn.
            const preview = (raw) => raw.replace(/\s+/g, ' ').trim().slice(0, 120);
            const index = th.items.findIndex((m) => m.state === 'sending' && preview(m.raw || '') === e.text);
            if (index >= 0) {
                th.items.splice(index, 1);
                changed = true;
            }
        }
        if (message.html === '') {
            // Tin quá dài nên sự kiện không kèm nội dung: tải lại trang mới nhất.
            try {
                changed = (await fetchMessages(cid)) || changed;
            } catch (error) {
                return;
            }
        } else {
            changed = mergeMessages(cid, [message]) || changed;
        }
        if (changed && cid === activeId) {
            const last = th.items[th.items.length - 1];
            if (last && last.id === e.mid && !e.mine) {
                appendMessageNode(last);
            } else {
                renderMessages();
            }
        }
    }
    if (viewing) {
        markRead(cid);
    } else if (cid === activeId && !e.mine) {
        refreshTypingUi(cid);
    }
};

/**
 * Làm mới khi mất đồng bộ (nối lại WebSocket, tab hiện lại, hoặc đang ở chế độ dự phòng).
 *
 * @param {Boolean} silent
 */
const resync = async(silent = true) => {
    await loadList(silent);
    if (activeId && thread(activeId).loaded) {
        try {
            if (await fetchMessages(activeId)) {
                renderMessages();
            }
        } catch (error) {
            // Lần sau thử lại.
        }
        markRead(activeId);
    }
};

const setConnection = (state) => {
    const chip = $('[data-region="conn"]');
    let key = 'off';
    let text = t('chatpolling');
    if (wsEnabled && state === 'open') {
        key = 'live';
        text = t('chatlive');
    } else if (wsEnabled && (state === 'connecting' || state === 'retry')) {
        key = 'wait';
        text = t('chatreconnecting');
    }
    chip.dataset.state = key;
    // Nhãn ngắn trong chip (để không đẩy tiêu đề "Chat" bị cắt); lời giải thích đầy đủ nằm ở tooltip.
    chip.title = key === 'off' ? t('chatdelayed') : '';
    $('[data-region="conn-text"]', chip).textContent = text;
};

// ---------------------------------------------------------------------------------------------------------------------
// Hộp thoại: chọn người, tạo nhóm.
// ---------------------------------------------------------------------------------------------------------------------

const dialog = () => $('[data-region="dialog"]');

const closeDialog = () => {
    const d = dialog();
    if (d.open) {
        d.close();
    }
    d.replaceChildren();
};

/**
 * Hộp thoại tìm và chọn người (một người hoặc nhiều người).
 *
 * @param {Object} o
 * @param {String} o.title
 * @param {Boolean} o.multiple Chọn nhiều người (có nút xác nhận) hay một người (bấm là xong).
 * @param {Boolean} o.withName Có ô nhập tên nhóm.
 * @param {String} o.confirm Nhãn nút xác nhận.
 * @param {Number[]} o.exclude Id người không hiện (đã ở trong nhóm).
 * @param {Function} o.onDone async (users[], name) => void
 */
const openPicker = (o) => {
    const d = dialog();
    const chosen = new Map();
    const exclude = new Set(o.exclude || []);
    const nameInput = o.withName ? h('input', {
        type: 'text', class: 'form-control', maxlength: '100', placeholder: t('groupnameplaceholder'),
        'aria-label': t('groupname'),
    }) : null;
    const search = h('input', {
        type: 'search', class: 'form-control', placeholder: t('chatpicker'), 'aria-label': t('chatpicker'), autocomplete: 'off',
    });
    const results = h('ul', {class: 'nttchat-picker__results'});
    const chips = h('div', {class: 'nttchat-picker__chips'});
    const confirm = h('button', {type: 'button', class: 'btn btn-primary', disabled: true}, o.confirm);
    const hint = h('p', {class: 'nttchat-picker__hint'}, t('chatpickerempty'));

    const refreshChips = () => {
        chips.replaceChildren(...[...chosen.values()].map((u) => h('span', {class: 'nttchat-chip'},
            u.fullname,
            h('button', {type: 'button', 'aria-label': t('remove'), onclick: () => {
                chosen.delete(u.id);
                refreshChips();
            }}, '×')
        )));
        confirm.disabled = chosen.size === 0 || Boolean(nameInput && nameInput.value.trim() === '');
    };

    const choose = async(user) => {
        if (!o.multiple) {
            confirm.disabled = true;
            try {
                await o.onDone([user], '');
                closeDialog();
            } catch (error) {
                Notification.exception(error);
                confirm.disabled = false;
            }
            return;
        }
        chosen.set(user.id, user);
        refreshChips();
    };

    let searchVersion = 0;
    const runSearch = debounce(async(version, query) => {
        const isCurrent = () => d.open && search.isConnected && searchVersion === version && search.value.trim() === query;
        if (!isCurrent()) {
            return;
        }
        try {
            const found = await call('local_nttchat_search_users', {query}, true);
            if (!isCurrent()) {
                return;
            }
            const users = found.users.filter((u) => !exclude.has(u.id));
            hint.hidden = users.length > 0;
            hint.textContent = t('nosearchresults');
            users.forEach((u) => {
                rememberPerson(u);
                results.append(h('li', {}, h('button', {type: 'button', class: 'nttchat-picker__row', onclick: () => choose(u)},
                    avatar(u.fullname, u.profileimageurlsmall, 's'), h('span', {}, u.fullname),
                    chosen.has(u.id) ? h('span', {class: 'nttchat-picker__tick'}, '✓') : null
                )));
            });
        } catch (error) {
            if (!isCurrent()) {
                return;
            }
            hint.hidden = false;
            hint.textContent = t('chatloaderror');
        }
    }, SEARCH_DELAY);
    search.addEventListener('input', () => {
        const version = ++searchVersion;
        const query = search.value.trim();
        results.replaceChildren();
        hint.hidden = query.length >= SEARCH_MIN;
        if (query.length < SEARCH_MIN) {
            hint.textContent = t('chatpickerempty');
            return;
        }
        runSearch(version, query);
    });
    if (nameInput) {
        nameInput.addEventListener('input', refreshChips);
    }

    confirm.addEventListener('click', async() => {
        confirm.disabled = true;
        try {
            await o.onDone([...chosen.values()], nameInput ? nameInput.value.trim() : '');
            closeDialog();
        } catch (error) {
            Notification.exception(error);
            refreshChips();
        }
    });

    d.replaceChildren(...[
        h('div', {class: 'nttchat-dialog__head'},
            h('h2', {}, o.title),
            h('button', {type: 'button', class: 'nttchat-iconbtn', 'aria-label': t('cancel'), onclick: closeDialog})
        ),
        h('div', {class: 'nttchat-dialog__body'},
            nameInput,
            search,
            o.multiple ? chips : null,
            hint,
            results
        ),
        o.multiple ? h('div', {class: 'nttchat-dialog__foot'},
            h('button', {type: 'button', class: 'btn btn-secondary', onclick: closeDialog}, t('cancel')),
            confirm
        ) : null
    ].filter(Boolean));
    d.querySelector('.nttchat-iconbtn').insertAdjacentHTML('beforeend', ICON.close);
    refreshChips();
    d.showModal();
    (nameInput || search).focus();
};

const newDirect = () => openPicker({
    title: t('chatstartchat'),
    multiple: false,
    confirm: '',
    onDone: async([user]) => {
        const opened = await call('local_nttchat_open_direct', {userid: user.id});
        if (!convs.has(opened.conversationid)) {
            convs.set(opened.conversationid, {
                id: opened.conversationid, type: TYPE_DIRECT, name: user.fullname, image: user.profileimageurlsmall || '',
                otherId: user.id, online: false, unread: 0, muted: false, membercount: 2, last: null,
                activity: Math.floor(Date.now() / 1000), draft: true,
            });
        }
        closeDialog(); // Đóng hộp thoại ngay, không bắt người dùng chờ tải tin nhắn.
        await openConversation(opened.conversationid);
    },
});

const newGroup = () => openPicker({
    title: t('newgroup'),
    multiple: true,
    withName: true,
    confirm: t('creategroup'),
    onDone: async(users, name) => {
        const created = await call('local_nttchat_create_group', {name, memberids: users.map((u) => u.id)});
        closeDialog();
        await loadList(true);
        await openConversation(created.id);
    },
});

// ---------------------------------------------------------------------------------------------------------------------
// Khung thông tin (bên phải).
// ---------------------------------------------------------------------------------------------------------------------

const detailsEl = () => $('[data-region="details"]');

/** Close the details sidebar panel. */
function closeDetails() {
    const el = detailsEl();
    el.hidden = true;
    el.replaceChildren();
    root.classList.remove('has-details');
}

const confirmAction = (title, question, label) => Notification.saveCancelPromise(title, question, label);

/**
 * @param {Number} cid
 * @param {Object} g Nhóm từ local_nttchat_get_groups.
 */
const renderGroupDetails = (cid, g) => {
    const el = detailsEl();
    const manage = g.isowner && !g.iscourseroom;
    const reload = async() => {
        await loadList(true);
        if (convs.has(cid)) {
            renderHeader();
            showDetails();
        }
    };
    const rename = manage ? h('form', {class: 'nttchat-details__rename', onsubmit: async(ev) => {
        ev.preventDefault();
        const value = ev.target.elements.name.value.trim();
        if (value !== '' && value !== g.name) {
            try {
                await call('local_nttchat_rename_group', {groupid: cid, name: value});
                await reload();
            } catch (error) {
                Notification.exception(error);
            }
        }
    }},
    h('input', {type: 'text', name: 'name', class: 'form-control', value: g.name, maxlength: '100', 'aria-label': t('groupname')}),
    h('button', {type: 'submit', class: 'btn btn-primary'}, t('save'))) : null;

    const rows = g.members.map((m) => h('li', {class: 'nttchat-member'},
        avatar(m.fullname, m.profileimageurlsmall, 's'),
        h('span', {class: 'nttchat-member__name'}, m.fullname),
        m.isowner ? h('span', {class: 'nttchat-tag'}, t('owner')) : null,
        manage && !m.isowner ? h('button', {type: 'button', class: 'nttchat-iconbtn nttchat-iconbtn--sm', title: t('remove'),
            'aria-label': t('remove'), onclick: async() => {
                try {
                    await confirmAction(t('remove'), t('removeconfirm', m.fullname), t('remove'));
                } catch (cancelled) {
                    return;
                }
                try {
                    await call('local_nttchat_remove_member', {groupid: cid, userid: m.id});
                    await reload();
                } catch (error) {
                    Notification.exception(error);
                }
            }}) : null
    ));
    rows.forEach((row) => {
        const button = row.querySelector('button');
        if (button) {
            button.insertAdjacentHTML('beforeend', ICON.close);
        }
    });

    // Bỏ phần tử rỗng (null/false): replaceChildren sẽ in chữ "null" nếu để lọt.
    el.replaceChildren(...[
        h('div', {class: 'nttchat-details__head'},
            h('strong', {}, t('chatgroupdetails')),
            h('button', {type: 'button', class: 'nttchat-iconbtn', 'aria-label': t('cancel'), onclick: closeDetails})
        ),
        h('div', {class: 'nttchat-details__hero'},
            avatar(g.name, '', 'l', true),
            h('strong', {}, g.name),
            h('span', {class: 'nttchat-muted'}, t('membercount', g.membercount)),
            g.iscourseroom ? h('span', {class: 'nttchat-tag'}, t('courseroom')) : null
        ),
        g.iscourseroom ? h('p', {class: 'nttchat-muted nttchat-details__note'}, t('courseroomreadonly')) : null,
        rename,
        h('div', {class: 'nttchat-details__section'},
            h('div', {class: 'nttchat-details__label'},
                h('span', {}, t('members')),
                manage ? h('button', {type: 'button', class: 'btn btn-sm btn-outline-primary', onclick: () => openPicker({
                    title: t('searchmembers'),
                    multiple: true,
                    confirm: t('add'),
                    exclude: g.members.map((m) => m.id),
                    onDone: async(users) => {
                        await call('local_nttchat_add_members', {groupid: cid, userids: users.map((u) => u.id)});
                        await reload();
                    },
                })}, t('add')) : null
            ),
            h('ul', {class: 'nttchat-members'}, rows)
        ),
        h('div', {class: 'nttchat-details__actions'},
            !g.iscourseroom && !g.external ? h('button', {type: 'button', class: 'btn btn-outline-secondary', onclick: async() => {
                try {
                    await confirmAction(t('leavegroup'), t('leaveconfirm'), t('leavegroup'));
                } catch (cancelled) {
                    return;
                }
                try {
                    await call('local_nttchat_leave_group', {groupid: cid});
                    convs.delete(cid);
                    threads.delete(cid);
                    closeConversation();
                    await loadList(true);
                } catch (error) {
                    Notification.exception(error);
                }
            }}, t('leavegroup')) : null,
            manage ? h('button', {type: 'button', class: 'btn btn-outline-danger', onclick: async() => {
                try {
                    await confirmAction(t('deletegroup'), t('deleteconfirm'), t('deletegroup'));
                } catch (cancelled) {
                    return;
                }
                try {
                    await call('local_nttchat_delete_group', {groupid: cid});
                    convs.delete(cid);
                    threads.delete(cid);
                    closeConversation();
                    await loadList(true);
                } catch (error) {
                    Notification.exception(error);
                }
            }}, t('deletegroup')) : null
        )
    ].filter(Boolean));
};

const renderDirectDetails = (c) => {
    const el = detailsEl();
    el.replaceChildren(
        h('div', {class: 'nttchat-details__head'},
            h('strong', {}, t('chatdetails')),
            h('button', {type: 'button', class: 'nttchat-iconbtn', 'aria-label': t('cancel'), onclick: closeDetails})
        ),
        h('div', {class: 'nttchat-details__hero'},
            avatar(c.name, c.image, 'l'),
            h('strong', {}, c.name),
            c.online ? h('span', {class: 'nttchat-muted'}, t('chatonline')) : null
        ),
        h('div', {class: 'nttchat-details__actions'},
            h('a', {class: 'btn btn-outline-primary', href: `${M.cfg.wwwroot}/user/view.php?id=${c.otherId}`}, c.name)
        )
    );
};

/** Render the details sidebar panel for the active conversation. */
function showDetails() {
    const c = convs.get(activeId);
    const el = detailsEl();
    if (!c) {
        return;
    }
    el.hidden = false;
    root.classList.add('has-details');
    if (c.type === TYPE_DIRECT) {
        renderDirectDetails(c);
        el.querySelector('.nttchat-details__head .nttchat-iconbtn').insertAdjacentHTML('beforeend', ICON.close);
        return;
    }
    const cid = c.id;
    call('local_nttchat_get_groups').then((result) => {
        const g = result.groups.find((x) => x.id === cid);
        if (activeId !== cid || el.hidden) {
            return;
        }
        if (g) {
            renderGroupDetails(cid, g);
        } else {
            // Nhóm không do plugin quản lý (vd: core_group của Moodle): chỉ hiện thông tin cơ bản.
            renderGroupDetails(cid, {id: cid, name: c.name, membercount: c.membercount, members: [], isowner: false,
                iscourseroom: false, external: true});
        }
        el.querySelector('.nttchat-details__head .nttchat-iconbtn').insertAdjacentHTML('beforeend', ICON.close);
        return;
    }).catch(Notification.exception);
}

// ---------------------------------------------------------------------------------------------------------------------
// Khởi động.
// ---------------------------------------------------------------------------------------------------------------------

const onClick = (event) => {
    const item = event.target.closest('.nttchat-item');
    if (item && root.contains(item)) {
        openConversation(Number(item.dataset.id));
        return;
    }
    const tabButton = event.target.closest('[data-tab]');
    if (tabButton) {
        tab = tabButton.dataset.tab;
        root.querySelectorAll('[data-tab]').forEach((b) => {
            const on = b === tabButton;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-selected', on ? 'true' : 'false');
            b.tabIndex = on ? 0 : -1;
        });
        root.querySelector('#nttchat-tab-panel').setAttribute('aria-labelledby', tabButton.id);
        renderList();
        return;
    }
    const action = event.target.closest('[data-action]');
    if (!action || !root.contains(action)) {
        return;
    }
    switch (action.dataset.action) {
        case 'new-chat':
            newDirect();
            break;
        case 'new-group':
            newGroup();
            break;
        case 'back':
            closeConversation();
            break;
        case 'details':
            if (detailsEl().hidden) {
                showDetails();
            } else {
                closeDetails();
            }
            break;
        case 'older':
            loadOlder();
            break;
        case 'jump':
            scrollToBottom();
            markRead(activeId);
            break;
        case 'retry': {
            const failed = thread(activeId).items.find((m) => m.temp === action.dataset.temp);
            if (failed && convs.get(activeId)?.canSend !== false) {
                sendText(activeId, failed.raw, failed);
            }
            break;
        }
        default:
            break;
    }
};

/**
 * @param {Object} config
 * @param {Number} config.userid
 * @param {Number} config.open Id hội thoại mở sẵn (0 = không).
 * @param {Boolean} config.ws WebSocket được bật.
 * @param {String} config.lang
 */
export const init = async(config) => {
    root = document.querySelector('[data-region="nttchat-app"]');
    if (!root) {
        return;
    }
    userId = Number(config.userid);
    locale = config.lang || undefined;
    wsEnabled = Boolean(config.ws);

    const strings = await getStrings(STRING_KEYS.map((key) => ({key, component: 'local_nttchat'})));
    STRING_KEYS.forEach((key, i) => {
        S[key] = strings[i];
    });

    root.addEventListener('click', onClick);
    root.querySelector('[role="tablist"]').addEventListener('keydown', (event) => {
        const tabs = [...root.querySelectorAll('[role="tablist"] [role="tab"]')];
        const current = tabs.indexOf(event.target);
        if (current < 0) {
            return;
        }
        let next;
        switch (event.key) {
            case 'ArrowRight':
                next = (current + 1) % tabs.length;
                break;
            case 'ArrowLeft':
                next = (current + tabs.length - 1) % tabs.length;
                break;
            case 'Home':
                next = 0;
                break;
            case 'End':
                next = tabs.length - 1;
                break;
            default:
                return;
        }
        event.preventDefault();
        tabs[next].focus();
        tabs[next].click();
    });
    $('[data-region="filter"]').addEventListener('input', debounce((event) => {
        filterText = event.target.value.trim().toLowerCase();
        renderList();
    }, 120));
    const input = $('[data-region="input"]');
    input.addEventListener('input', onInput);
    input.addEventListener('keydown', onKeydown);
    $('[data-region="composer"]').addEventListener('submit', (event) => {
        event.preventDefault();
        submitComposer();
    });
    messagesEl().addEventListener('scroll', () => {
        const jump = $('[data-region="conv"] [data-action="jump"]');
        if (!jump.hidden && atBottom()) {
            jump.hidden = true;
            markRead(activeId);
        }
    });
    dialog().addEventListener('close', () => dialog().replaceChildren());

    Socket.onStatus(setConnection);
    if (wsEnabled) {
        Socket.on('message', onIncoming);
        Socket.on('typing', onTyping);
        Socket.on('open', ({reconnect}) => {
            // Tin đến trong lúc chưa có WebSocket: bù bằng một lần tải lại (lần nối đầu tiên cũng bù, vì giữa lúc tải trang
            // và lúc nối xong có thể đã có tin).
            resync(true);
            if (!reconnect) {
                return;
            }
        });
        Socket.start();
    }
    setConnection(Socket.getStatus());

    // Dự phòng: khi WebSocket không nối được thì làm mới định kỳ (chỉ khi tab đang hiện).
    fallbackTimer = setInterval(() => {
        if (!document.hidden && Socket.getStatus() !== 'open') {
            resync(true);
        }
    }, FALLBACK_POLL_MS);

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            hiddenAt = Date.now();
            return;
        }
        if (Date.now() - hiddenAt > 20000) {
            resync(true);
        } else if (activeId) {
            markRead(activeId);
        }
    });
    window.addEventListener('focus', () => {
        if (activeId) {
            markRead(activeId);
        }
    });
    document.addEventListener('nttchat:open', (event) => {
        const cid = Number(event.detail?.conversationid || 0);
        if (cid) {
            openConversation(cid);
        }
    });

    await loadList();
    if (config.open) {
        openConversation(Number(config.open));
    }
};

/** Chỉ để kiểm thử từ bên ngoài (đóng bộ hẹn giờ khi huỷ trang). */
export const destroy = () => {
    clearInterval(fallbackTimer);
};
