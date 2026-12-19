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
 * Ô soạn tin nhắn (tự co giãn, Enter để gửi, Shift+Enter xuống dòng).
 *
 * @module     local_nttchat/chat/Composer
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useLayoutEffect, useRef, useState, type KeyboardEvent} from 'react';
import {IconSend} from '../ui/icons';
import {useEnv} from '../ui/shared';
import type {ChatStore} from './store';

const AUTOSIZE_MAX = 140;

const autosize = (input: HTMLTextAreaElement): void => {
    input.style.height = 'auto';
    // scrollHeight không tính viền; thiếu phần này ô cao hơn nội dung 1-2px và trình duyệt (nhất là Chrome trên Linux)
    // hiện thanh cuộn có mũi tên ở góc ô.
    const wanted = input.scrollHeight + (input.offsetHeight - input.clientHeight);
    input.style.height = `${Math.min(wanted, AUTOSIZE_MAX)}px`;
    input.style.overflowY = wanted > AUTOSIZE_MAX ? 'auto' : 'hidden';
};

/** Ô soạn tin: Enter gửi, Shift+Enter xuống dòng (bỏ qua Enter khi đang ghép chữ bằng bộ gõ tiếng Việt / CJK). */
export function Composer({store, resetKey, denied}: {store: ChatStore; resetKey: number; denied: boolean}) {
    const {t} = useEnv();
    const input = useRef<HTMLTextAreaElement>(null);
    const [text, setText] = useState('');

    // Mở hội thoại khác: xoá ô soạn, và (trên máy có chuột) đưa con trỏ vào ô.
    useLayoutEffect(() => {
        setText('');
        if (window.matchMedia('(pointer: fine)').matches) {
            input.current?.focus();
        }
    }, [resetKey]);

    useLayoutEffect(() => {
        if (input.current) {
            autosize(input.current);
        }
    }, [text]);

    const submit = () => {
        const value = text.replace(/\s+$/g, '');
        if (value.trim() === '' || denied) {
            return;
        }
        setText('');
        store.send(value);
    };

    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
            event.preventDefault();
            submit();
        }
    };

    return (
        <form className="nttchat-composer" data-region="composer" autoComplete="off" onSubmit={(event) => {
            event.preventDefault();
            submit();
        }}>
            <textarea rows={1} data-region="input" maxLength={4000} ref={input} value={text} disabled={denied}
                      placeholder={t('chatplaceholder')} aria-label={t('chatplaceholder')}
                      onChange={(event) => {
                          setText(event.target.value);
                          if (event.target.value.trim() !== '') {
                              store.notifyTyping();
                          }
                      }}
                      onKeyDown={onKeyDown}/>
            <button type="submit" className="nttchat-send" data-region="send" disabled={denied || text.trim() === ''}
                    title={t('chatsend')} aria-label={t('chatsend')}><IconSend/></button>
        </form>
    );
}
