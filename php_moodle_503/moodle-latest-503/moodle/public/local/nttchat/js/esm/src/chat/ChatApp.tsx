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
 * Giao diện trang chat: danh sách hội thoại, khung tin nhắn và chi tiết.
 *
 * @module     local_nttchat/chat/ChatApp
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useMemo, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode} from 'react';
import {type Conversation, type Host, type Translate, TYPE_DIRECT, TYPE_GROUP} from '../types';
import {Clock, debounce} from '../util';
import {IconBack, IconDown, IconEmpty, IconInfo, IconNewChat, IconNewGroup, IconSearch} from '../ui/icons';
import {PeoplePicker, type PickerOptions} from '../ui/PeoplePicker';
import {Avatar, EnvContext, useEnv} from '../ui/shared';
import {Composer} from './Composer';
import {DetailsPanel} from './DetailsPanel';
import {MessageList} from './MessageList';
import {ChatStore, type ChatConfig, type ChatSnapshot, type Tab} from './store';

export interface ChatProps extends ChatConfig {
    groupsurl: string;
}

const typingText = (names: string[] | undefined, t: Translate): string => {
    if (!names || names.length === 0) {
        return '';
    }
    return names.length === 1 ? t('chattyping', names[0].split(/\s+/)[0]) : t('chattypingmany');
};

function ConversationItem({c, snap, clock, onOpen}: {c: Conversation; snap: ChatSnapshot; clock: Clock; onOpen: () => void}) {
    const {t} = useEnv();
    const typing = typingText(snap.typing[c.id], t);
    const classes = ['nttchat-item'];
    if (c.id === snap.activeId) {
        classes.push('is-active');
    }
    if (c.unread > 0) {
        classes.push('is-unread');
    }
    let preview = '';
    if (c.last) {
        let prefix = '';
        const sender = snap.people.get(c.last.from);
        if (c.last.from === snap.userId) {
            prefix = `${t('chatyou')}: `;
        } else if (c.type === TYPE_GROUP && sender) {
            prefix = `${sender.fullname.split(/\s+/).pop()}: `;
        }
        preview = prefix + c.last.text;
    } else if (c.type === TYPE_GROUP && c.membercount) {
        preview = t('membercount', c.membercount);
    }
    return (
        <li>
            <button type="button" className={classes.join(' ')} data-id={c.id} onClick={onOpen}>
                <Avatar name={c.name} url={c.image} group={c.type === TYPE_GROUP}>
                    {c.type === TYPE_DIRECT && c.online ? <i className="nttchat-presence" title={t('chatonline')}/> : null}
                </Avatar>
                <span className="nttchat-item__body">
                    <span className="nttchat-item__top">
                        <strong className="nttchat-item__name">{c.name}</strong>
                        <time className="nttchat-item__time">{clock.shortTime(c.last ? c.last.time : 0)}</time>
                    </span>
                    <span className="nttchat-item__bottom">
                        <span className={`nttchat-item__preview${typing ? ' is-typing' : ''}`}>{typing || preview}</span>
                        {c.unread > 0 ?
                            <span className={`nttchat-badge${c.muted ? ' is-muted' : ''}`}>{c.unread > 99 ? '99+' : c.unread}</span> :
                            null}
                    </span>
                </span>
            </button>
        </li>
    );
}

function Sidebar({store, snap, clock, groupsurl, onNewChat, onNewGroup}: {
    store: ChatStore; snap: ChatSnapshot; clock: Clock; groupsurl: string; onNewChat: () => void; onNewGroup: () => void;
}) {
    const {t} = useEnv();
    const [text, setText] = useState('');
    const applyFilter = useMemo(() => debounce((value: string) => store.setFilter(value), 120), [store]);
    useEffect(() => () => applyFilter.cancel(), [applyFilter]);
    const tabs: Array<[Tab, string]> = [['all', 'chattabsall'], ['direct', 'chattabsdirect'], ['groups', 'chattabsgroups']];
    // Bàn phím cho tab theo mẫu WAI-ARIA: mũi tên / Home / End chuyển tab và đưa tiêu điểm theo.
    const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const current = tabs.findIndex(([key]) => key === snap.tab);
        let next: number;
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
        store.setTab(tabs[next][0]);
        document.getElementById(`nttchat-tab-${tabs[next][0]}`)?.focus();
    };
    const connText = snap.conn === 'live' ? t('chatlive') : snap.conn === 'wait' ? t('chatreconnecting') : t('chatpolling');

    let state: ReactNode = null;
    if (snap.listState === 'loading') {
        state = null;
    } else if (snap.listState === 'error') {
        state = <><span>{t('chatloaderror')}</span> <button type="button" className="btn btn-link p-0"
                                                            onClick={() => store.loadList()}>{t('chatretry')}</button></>;
    } else if (snap.conversations.length === 0) {
        state = snap.totalConversations === 0 ? t('chatnoconversations') : t('chatnomatches');
    }

    return (
        <aside className="nttchat-side" data-region="side">
            <header className="nttchat-side__head">
                <h1 className="nttchat-side__title">{t('chatpagetitle')}</h1>
                <span className="nttchat-conn" data-region="conn" data-state={snap.conn} role="status"
                      title={snap.conn === 'off' ? t('chatdelayed') : undefined}>
                    <i className="nttchat-conn__dot" aria-hidden="true"/><span data-region="conn-text">{connText}</span>
                </span>
                <div className="nttchat-side__actions">
                    <button type="button" className="nttchat-iconbtn" data-action="new-chat" title={t('chatnewchat')}
                            aria-label={t('chatnewchat')} onClick={onNewChat}><IconNewChat/></button>
                    <button type="button" className="nttchat-iconbtn" data-action="new-group" title={t('chatnewgroup')}
                            aria-label={t('chatnewgroup')} onClick={onNewGroup}><IconNewGroup/></button>
                </div>
            </header>
            <div className="nttchat-search">
                <IconSearch/>
                <input type="search" data-region="filter" autoComplete="off" value={text}
                       placeholder={t('chatsearchplaceholder')} aria-label={t('chatsearchplaceholder')}
                       onChange={(event) => {
                           setText(event.target.value);
                           applyFilter(event.target.value);
                       }}/>
            </div>
            <div className="nttchat-tabs" role="tablist" aria-label={t('chatpagetitle')} onKeyDown={onTabKeyDown}>
                {tabs.map(([key, label]) => (
                    <button type="button" role="tab" key={key} id={`nttchat-tab-${key}`} aria-controls="nttchat-tab-panel"
                            className={snap.tab === key ? 'is-active' : undefined} aria-selected={snap.tab === key}
                            tabIndex={snap.tab === key ? 0 : -1} data-tab={key} onClick={() => store.setTab(key)}>{t(label)}</button>
                ))}
            </div>
            <div className="nttchat-tab-panel" id="nttchat-tab-panel" role="tabpanel" aria-labelledby={`nttchat-tab-${snap.tab}`}>
                <ul className="nttchat-list" data-region="list" aria-label={t('chatpagetitle')}>
                    {snap.conversations.map((c) => (
                        <ConversationItem key={c.id} c={c} snap={snap} clock={clock} onOpen={() => store.openConversation(c.id)}/>
                    ))}
                </ul>
                <div className={`nttchat-list__state${snap.listState === 'loading' ? ' is-loading' : ''}`} data-region="list-state">
                    {state}
                </div>
            </div>
            <a className="nttchat-side__foot" href={groupsurl}>{t('chatmanagegroups')}</a>
        </aside>
    );
}

function Conversation_({store, snap, clock, detailsOpen, onToggleDetails}: {
    store: ChatStore; snap: ChatSnapshot; clock: Clock; detailsOpen: boolean; onToggleDetails: () => void;
}) {
    const {t} = useEnv();
    const c = snap.active as Conversation;
    const typing = typingText(snap.typing[c.id], t);
    let sub = '';
    if (typing) {
        sub = typing;
    } else if (c.type === TYPE_DIRECT) {
        sub = c.online ? t('chatonline') : '';
    } else {
        sub = c.membercount ? t('membercount', c.membercount) : '';
    }
    const subClasses = [typing ? 'is-typing' : '', !typing && c.type === TYPE_DIRECT && c.online ? 'is-online' : ''].filter(Boolean);
    return (
        <div className="nttchat-conv" data-region="conv">
            <header className="nttchat-conv__head">
                <button type="button" className="nttchat-iconbtn nttchat-back" data-action="back" title={t('chatback')}
                        aria-label={t('chatback')} onClick={() => store.closeConversation()}><IconBack/></button>
                <Avatar name={c.name} url={c.image} group={c.type === TYPE_GROUP}/>
                <div className="nttchat-conv__title">
                    <strong data-region="conv-name">{c.name}</strong>
                    <span data-region="conv-sub" className={subClasses.join(' ') || undefined}>{sub}</span>
                </div>
                <button type="button" className="nttchat-iconbtn" data-action="details" title={t('chatdetails')}
                        aria-label={t('chatdetails')} aria-expanded={detailsOpen} onClick={onToggleDetails}><IconInfo/></button>
            </header>
            <MessageList key={c.id} store={store} snap={snap} conversation={c} clock={clock}/>
            <button type="button" className="nttchat-jump" data-action="jump" hidden={!snap.jump}
                    title={t('chatjumplatest')} aria-label={t('chatjumplatest')} onClick={() => store.jumpToLatest()}>
                <IconDown/>
            </button>
            <p className="nttchat-send-permission" data-region="send-permission" role="status" hidden={c.canSend !== false}>
                {t('chatsendnotallowed')}
            </p>
            <Composer store={store} resetKey={snap.composerReset} denied={c.canSend === false}/>
        </div>
    );
}

function ChatRoot({store, groupsurl}: {store: ChatStore; groupsurl: string}) {
    const {t, locale} = useEnv();
    const snap = useSyncExternalStore(store.subscribe, store.getSnapshot);
    const clock = useMemo(() => new Clock(locale, t), [locale, t]);
    const [picker, setPicker] = useState<PickerOptions | null>(null);
    const [detailsOpen, setDetailsOpen] = useState(false);

    // Đổi hội thoại thì đóng khung thông tin.
    useEffect(() => setDetailsOpen(false), [snap.activeId]);

    const openNewChat = () => setPicker({
        title: t('chatstartchat'),
        multiple: false,
        onFound: (users) => store.rememberUsers(users),
        onDone: async([user]) => {
            const cid = await store.prepareDirect(user);
            // Đóng hộp thoại ngay (người gọi đóng sau khi onDone xong), không bắt người dùng chờ tải tin nhắn.
            setPicker(null);
            store.openConversation(cid);
        },
    });
    const openNewGroup = () => setPicker({
        title: t('newgroup'),
        multiple: true,
        withName: true,
        confirm: t('creategroup'),
        onFound: (users) => store.rememberUsers(users),
        onDone: async(users, name) => {
            const id = await store.createGroup(users, name);
            setPicker(null);
            store.openConversation(id);
        },
    });

    const showDetails = detailsOpen && snap.active !== null;
    return (
        <div className={`nttchat-app${showDetails ? ' has-details' : ''}`} data-region="nttchat-app" data-userid={snap.userId}
             data-active-conversation={snap.activeId} data-view={snap.view}>
            <Sidebar store={store} snap={snap} clock={clock} groupsurl={groupsurl} onNewChat={openNewChat}
                     onNewGroup={openNewGroup}/>
            <section className="nttchat-main" data-region="main">
                <div className="nttchat-empty" data-region="empty" hidden={snap.active !== null}>
                    <IconEmpty/>
                    <h2>{t('chatemptytitle')}</h2>
                    <p>{t('chatemptytext')}</p>
                </div>
                {snap.active ?
                    <Conversation_ store={store} snap={snap} clock={clock} detailsOpen={showDetails}
                                   onToggleDetails={() => setDetailsOpen((open) => !open)}/> : null}
                {showDetails && snap.active ?
                    <DetailsPanel store={store} conversation={snap.active} onClose={() => setDetailsOpen(false)}/> : null}
            </section>
            {picker ? <PeoplePicker options={picker} onClose={() => setPicker(null)}/> : null}
        </div>
    );
}

/** Dựng store và cây React của trang chat (index.ts gắn vào DOM). */
export const createChatApp = (host: Host, props: ChatProps, t: Translate) => {
    const store = new ChatStore(host, props, t);
    const env = {host, t, locale: props.lang || undefined};
    const element = (
        <EnvContext.Provider value={env}>
            <ChatRoot store={store} groupsurl={props.groupsurl}/>
        </EnvContext.Provider>
    );
    return {store, element};
};
