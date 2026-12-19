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
 * Danh sách tin nhắn: ngăn cách theo ngày, tải tin cũ hơn, nút nhảy tới tin mới nhất, thử gửi lại.
 *
 * @module     local_nttchat/chat/MessageList
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {memo, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {type Conversation, type Message, type Person, TYPE_GROUP} from '../types';
import {Clock} from '../util';
import {Avatar, useEnv} from '../ui/shared';
import type {ChatSnapshot, ChatStore} from './store';

const CLUSTER_SECONDS = 300;
const NEAR_BOTTOM = 140;

/** Nội dung tin: HTML do Moodle đã lọc (format_text), giống ngăn kéo tin nhắn của lõi; công thức do bộ lọc của Moodle vẽ. */
const Bubble = memo(({html}: {html: string}) => {
    const {host} = useEnv();
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (ref.current) {
            host.renderMath(ref.current);
        }
    }, [html, host]);
    return <div className="nttchat-bubble" ref={ref} dangerouslySetInnerHTML={{__html: html}}/>;
});
Bubble.displayName = 'Bubble';

interface RowProps {
    m: Message;
    mine: boolean;
    joinsPrev: boolean;
    joinsNext: boolean;
    showDay: boolean;
    showAvatar: boolean;
    person: Person;
    clock: Clock;
    /** Có được gửi lại không (false khi Moodle báo người dùng không còn quyền gửi vào hội thoại này). */
    canRetry: boolean;
    onRetry: (temp: string) => void;
}

const MessageRow = memo(({m, mine, joinsPrev, joinsNext, showDay, showAvatar, person, clock, canRetry, onRetry}: RowProps) => {
    const {t} = useEnv();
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
    if (showAvatar) {
        classes.push('has-avatar');
    }
    let foot = null;
    if (m.state === 'failed') {
        foot = (
            <div role="status">
                <div className="nttchat-msg__error">{t('chatsendreason', m.error || t('chatunknownsenderror'))}</div>
                <button type="button" className="nttchat-msg__retry" disabled={!canRetry}
                        onClick={() => onRetry(m.temp || '')}>{t('chatsendfailed')}</button>
            </div>
        );
    } else if (!joinsNext) {
        foot = <span className="nttchat-msg__time">{clock.clock(m.time)}</span>;
    }
    // Dòng giờ / "gửi lại" nằm NGOÀI hàng [avatar | bong bóng] để avatar căn đáy theo bong bóng chứ không theo dòng giờ.
    return (
        <div className={classes.join(' ')} data-id={m.id || m.temp}>
            {showDay ? <div className="nttchat-day"><span>{clock.dayLabel(m.time)}</span></div> : null}
            <div className="nttchat-msg__row">
                {showAvatar ? (joinsNext ?
                    <Avatar name="" size="s" gap/> :
                    <Avatar name={person.fullname} url={person.image} size="s"/>) : null}
                <div className="nttchat-msg__col">
                    {showAvatar && !joinsPrev ? <span className="nttchat-msg__who">{person.fullname}</span> : null}
                    <Bubble html={m.html}/>
                </div>
            </div>
            {foot ? <div className="nttchat-msg__foot">{foot}</div> : null}
        </div>
    );
});
MessageRow.displayName = 'MessageRow';

interface ListProps {
    store: ChatStore;
    snap: ChatSnapshot;
    conversation: Conversation;
    clock: Clock;
}

/**
 * Khung tin nhắn. Cuộn: dính đáy khi đang ở đáy; mở hội thoại / gửi tin thì xuống đáy; tải tin cũ thì giữ nguyên tin đang
 * nhìn; tin mới đến khi đang đọc phía trên thì hiện nút "xuống tin mới nhất".
 */
export function MessageList({store, snap, conversation, clock}: ListProps) {
    const {t} = useEnv();
    const el = useRef<HTMLDivElement>(null);
    const atBottom = useRef(true);
    const offsetFromBottom = useRef(0);
    const lastSeq = useRef(-1);
    const [loadingOlder, setLoadingOlder] = useState(false);
    const thread = snap.thread;
    const items = useMemo(() => (thread ? thread.items : []), [thread]);

    const measure = () => {
        const node = el.current as HTMLDivElement;
        return node.scrollHeight - node.scrollTop - node.clientHeight < NEAR_BOTTOM;
    };

    useLayoutEffect(() => {
        const node = el.current;
        if (!node) {
            return;
        }
        const changed = lastSeq.current !== snap.scroll.seq;
        lastSeq.current = snap.scroll.seq;
        if (changed && snap.scroll.mode === 'bottom') {
            node.scrollTop = node.scrollHeight;
            atBottom.current = true;
        } else if (changed && snap.scroll.mode === 'older') {
            node.scrollTop = node.scrollHeight - offsetFromBottom.current;
            setLoadingOlder(false);
        } else if (atBottom.current) {
            node.scrollTop = node.scrollHeight;
        } else if (changed && snap.scroll.mode === 'auto') {
            const last = items[items.length - 1];
            if (last && last.from !== snap.userId) {
                store.showJump();
            }
        }
    });

    const rows = items.map((m, i) => {
        const prev = items[i - 1];
        const next = items[i + 1];
        const joinsPrev = Boolean(prev && prev.from === m.from && Clock.sameDay(prev.time, m.time) &&
            (m.time - prev.time) < CLUSTER_SECONDS);
        const joinsNext = Boolean(next && next.from === m.from && Clock.sameDay(next.time, m.time) &&
            (next.time - m.time) < CLUSTER_SECONDS);
        const mine = m.from === snap.userId;
        return (
            <MessageRow key={m.id || m.temp} m={m} mine={mine} joinsPrev={joinsPrev} joinsNext={joinsNext}
                        showDay={!prev || !Clock.sameDay(prev.time, m.time)}
                        showAvatar={!mine && conversation.type === TYPE_GROUP}
                        person={snap.people.get(m.from) || {id: m.from, fullname: '', image: ''}}
                        clock={clock} canRetry={conversation.canSend !== false} onRetry={(temp) => store.retry(temp)}/>
        );
    });

    return (
        <div className="nttchat-msgs" ref={el} tabIndex={0} role="log" aria-live="polite" data-region="messages"
             onScroll={() => {
                 atBottom.current = measure();
                 if (atBottom.current) {
                     store.reachedBottom();
                 }
             }}>
            {thread && thread.more && items.length > 0 ?
                <button type="button" className="nttchat-older" disabled={loadingOlder} onClick={() => {
                    const node = el.current as HTMLDivElement;
                    offsetFromBottom.current = node.scrollHeight - node.scrollTop;
                    setLoadingOlder(true);
                    store.loadOlder();
                }}>{t('chatloadolder')}</button> : null}
            {snap.threadError ? <div className="nttchat-hello">{t('chatloaderror')}</div> : null}
            {!snap.threadError && thread && thread.loaded && items.length === 0 ?
                <div className="nttchat-hello">{t('chatnomessages')}</div> : null}
            {rows}
        </div>
    );
}
