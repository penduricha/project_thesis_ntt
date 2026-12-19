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
 * Cầu nối giữa Moodle và giao diện React của plugin.
 *
 * Phần còn lại của giao diện không import module Moodle nào: mọi thứ nó cần (AJAX, chuỗi, thông báo lỗi, hộp xác nhận,
 * WebSocket, vẽ công thức bằng bộ lọc của Moodle, ngăn kéo tin nhắn) đi qua đối tượng Host dựng ở đây. Module AMD của
 * plugin và của lõi (core/notification, local_nttchat/socket...) được nạp bằng core/amd.
 *
 * @module     local_nttchat/host
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {fetchOne} from '@moodle/lms/core/ajax';
import config from '@moodle/lms/core/config';
import {requireAsync} from '@moodle/lms/core/amd';
import {getStrings} from '@moodle/lms/core/stringUtils';
import type {Host, SocketApi} from './types';

const COMPONENT = 'local_nttchat';

interface NotificationModule {
    exception(error: unknown): void;
    saveCancelPromise(title: string, question: string, label: string): Promise<unknown>;
    deleteCancelPromise(title: string, question: string, label: string): Promise<unknown>;
}

interface DrawerHelper {
    showConversation(args: {conversationid: number}): void;
    createConversationWithUser(args: {userid: number}): void;
}

/** Hiện lỗi bằng hộp thoại chuẩn của Moodle (dùng cả khi chưa dựng được Host). */
export const reportError = async(error: unknown): Promise<void> => {
    try {
        (await requireAsync<NotificationModule>('core/notification')).exception(error);
    } catch (e) {
        window.console.error(error);
    }
};

/** Dựng Host cho trang hiện tại. */
export const createHost = async(): Promise<Host> => {
    const [notification, filterEvents, realtime, socket] = await Promise.all([
        requireAsync<NotificationModule>('core/notification'),
        requireAsync<{notifyFilterContentUpdated(nodes: Element[]): void}>('core_filters/events'),
        requireAsync<{refreshUnread(userid: number): void}>('local_nttchat/realtime'),
        requireAsync<SocketApi>('local_nttchat/socket'),
    ]);
    return {
        // background = true: không kéo dài phiên đăng nhập (dùng cho các lần hỏi định kỳ).
        call: <T = any>(methodname: string, args: Record<string, unknown> = {}, background = false): Promise<T> =>
            fetchOne<T>({methodname, args}, {nosessionupdate: background}),
        getStrings: (keys: string[]) => getStrings(keys.map((key) => ({key, component: COMPONENT}))),
        notifyError: (error: unknown) => notification.exception(error),
        confirm: async(title: string, question: string, label: string, danger = false): Promise<boolean> => {
            try {
                if (danger) {
                    await notification.deleteCancelPromise(title, question, label);
                } else {
                    await notification.saveCancelPromise(title, question, label);
                }
                return true;
            } catch (cancelled) {
                return false;
            }
        },
        // Bộ lọc công thức (MathJax/KaTeX) của Moodle lắng nghe sự kiện này để vẽ lại công thức trong phần tử mới thêm.
        renderMath: (element: HTMLElement) => filterEvents.notifyFilterContentUpdated([element]),
        refreshUnread: (userid: number) => realtime.refreshUnread(userid),
        // Tên tham số là chữ THƯỜNG (conversationid): ngăn kéo thực sự đọc tên đó (xem realtime.js).
        showInDrawer: async(conversationid: number) => {
            (await requireAsync<DrawerHelper>('core_message/message_drawer_helper')).showConversation({conversationid});
        },
        startDirectInDrawer: async(userid: number) => {
            (await requireAsync<DrawerHelper>('core_message/message_drawer_helper')).createConversationWithUser({userid});
        },
        socket,
        wwwroot: config.wwwroot,
    };
};

/** Tải chuỗi của plugin thành bảng khoá => chuỗi. */
export const loadStrings = async(keys: string[]): Promise<Record<string, string>> => {
    const values = await getStrings(keys.map((key) => ({key, component: COMPONENT})));
    const table: Record<string, string> = {};
    keys.forEach((key, i) => {
        table[key] = values[i];
    });
    return table;
};
