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
 * Trang chat toàn màn hình. Moodle gắn component này vào templates/chat.mustache (data-react-component), props lấy từ chat.php.
 *
 * @module     local_nttchat/chat/ChatPage
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useState, type ReactElement} from 'react';
import {createHost, loadStrings, reportError} from '../host';
import {CHAT_STRINGS} from '../strings';
import {makeTranslate} from '../util';
import {createChatApp, type ChatProps} from './ChatApp';
import type {ChatStore} from './store';

/** Nạp host + chuỗi rồi dựng ứng dụng chat; huỷ kết nối WebSocket / bộ hẹn giờ khi bị gỡ khỏi trang. */
export default function ChatPage(props: ChatProps) {
    const [app, setApp] = useState<ReactElement | null>(null);

    useEffect(() => {
        let store: ChatStore | undefined;
        let cancelled = false;
        (async() => {
            const [host, strings] = await Promise.all([createHost(), loadStrings(CHAT_STRINGS)]);
            if (cancelled) {
                return;
            }
            const created = createChatApp(host, props, makeTranslate(strings));
            store = created.store;
            setApp(created.element);
            await store.start();
        })().catch(reportError);
        return () => {
            cancelled = true;
            store?.destroy();
        };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    return app;
}
