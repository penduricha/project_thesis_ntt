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
 * Giao diện trang "Nhóm chat": nhắn riêng, tạo nhóm, lọc và quản lý nhóm.
 *
 * @module     local_nttchat/groups/GroupsApp
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {Group, Host, Translate, User} from '../types';
import {debounce} from '../util';
import {EnvContext, useEnv, useSafely} from '../ui/shared';

const SEARCH_DELAY = 300;
const SEARCH_MIN = 2;

export interface GroupsProps {
    userid: number;
    /** Địa chỉ trang chat (chat.php) để mở hội thoại bằng ?id=; rỗng = dùng ngăn kéo tin nhắn của lõi. */
    chaturl: string;
    lang: string;
}

const chatLink = (chaturl: string, conversationid: number): string => {
    const url = new URL(chaturl, window.location.href);
    url.searchParams.set('id', String(conversationid));
    return url.toString();
};

/** Bỏ dấu và chữ hoa để lọc tên nhóm tiếng Việt ("Đại" khớp "dai"). */
const normalise = (value: string): string => value.toLocaleLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();

/** Mở một hội thoại: sang trang chat toàn màn hình nếu đang bật, không thì mở ngăn kéo lõi. */
const useOpenConversation = (chaturl: string) => {
    const {host} = useEnv();
    return useCallback(async(conversationid: number) => {
        if (chaturl) {
            window.location.assign(chatLink(chaturl, conversationid));
        } else {
            await host.showInDrawer(conversationid);
        }
    }, [chaturl, host]);
};

const Photo = ({url}: {url: string}) => <img src={url} alt="" className="nttchat-avatar" width={28} height={28}/>;

interface SearchProps {
    inputId: string;
    placeholder: string;
    actionLabel: string;
    /** Không hiện những người này (đã chọn / đã ở trong nhóm). */
    exclude?: Set<number>;
    onPick: (user: User) => void;
    clearKey?: number;
    label?: string;
    labelHidden?: boolean;
}

/** Ô tìm người + danh sách kết quả, mỗi dòng một nút hành động. */
function UserSearch({inputId, placeholder, actionLabel, exclude, onPick, clearKey = 0, label, labelHidden}: SearchProps) {
    const {host, t} = useEnv();
    const [query, setQuery] = useState('');
    const [users, setUsers] = useState<User[] | null>(null);
    const ticket = useRef(0);

    // `ticket` tăng ở MỖI lần gõ (xem onChange): kết quả cũ bị bỏ và không bấm được trong lúc chờ debounce hay chờ mạng.
    const run = useMemo(() => debounce(async(text: string) => {
        const mine = ticket.current;
        if (text.length < SEARCH_MIN) {
            return;
        }
        let result: {users: User[]};
        try {
            result = await host.call('local_nttchat_search_users', {query: text});
        } catch (error) {
            if (mine === ticket.current) {
                host.notifyError(error);
            }
            return;
        }
        if (mine === ticket.current) {
            setUsers(result.users);
        }
    }, SEARCH_DELAY), [host]);

    useEffect(() => () => run.cancel(), [run]);
    useEffect(() => {
        ticket.current++;
        setQuery('');
        setUsers(null);
    }, [clearKey]);

    const visible = (users || []).filter((u) => !(exclude && exclude.has(u.id)));
    return (
        <>
            {label ? <label className={labelHidden ? 'visually-hidden' : 'form-label'} htmlFor={inputId}>{label}</label> : null}
            <input type="search" id={inputId} className="form-control" autoComplete="off" value={query}
                   placeholder={placeholder} onChange={(event) => {
                       ticket.current++;
                       setUsers(null);
                       setQuery(event.target.value);
                       run(event.target.value.trim());
                   }}/>
            <ul className="list-unstyled mt-2 mb-0" aria-live="polite">
                {users === null ? null : visible.length === 0 ?
                    <li className="text-muted small">{t('nosearchresults')}</li> :
                    visible.map((u) => (
                        <li className="d-flex align-items-center justify-content-between py-1" key={u.id}>
                            <span className="d-flex align-items-center gap-2">
                                <Photo url={u.profileimageurlsmall}/>
                                <span>{u.fullname}</span>
                            </span>
                            <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => onPick(u)}>
                                {actionLabel}
                            </button>
                        </li>
                    ))}
            </ul>
        </>
    );
}

interface CardProps {
    group: Group;
    chaturl: string;
    open: boolean;
    onToggle: () => void;
    reload: () => Promise<void>;
}

function GroupCard({group: g, chaturl, open, onToggle, reload}: CardProps) {
    const {host, t} = useEnv();
    const safely = useSafely();
    const openConversation = useOpenConversation(chaturl);
    const [name, setName] = useState(g.name);
    useEffect(() => setName(g.name), [g.name]);
    const memberIds = useMemo(() => new Set(g.members.map((m) => m.id)), [g.members]);

    const confirmThen = async(title: string, question: string, work: () => Promise<unknown>) => {
        if (await host.confirm(title, question, title, true)) {
            await safely(async() => {
                await work();
                await reload();
            });
        }
    };

    return (
        <article className="card mb-3" data-region="group" data-groupid={g.id}>
            <div className="card-body">
                <div className="d-flex flex-wrap justify-content-between align-items-start gap-2">
                    <div>
                        <h3 className="h6 mb-1">
                            <span data-region="group-name">{g.name}</span>
                            {g.isowner ? <span className="badge bg-primary ms-1">{t('owner')}</span> : null}
                            {g.iscourseroom ? <span className="badge bg-info text-dark ms-1">{t('courseroom')}</span> : null}
                        </h3>
                        <div className="text-muted small">{t('membercount', g.membercount)}</div>
                        {g.iscourseroom ? <div className="text-muted small">{t('courseroomhelp')}</div> : null}
                        <div className="d-flex flex-wrap gap-1 mt-2">
                            {g.members.map((m) => (
                                <img key={m.id} src={m.profileimageurlsmall} alt={m.fullname} title={m.fullname}
                                     className="nttchat-avatar" width={28} height={28}/>
                            ))}
                        </div>
                    </div>
                    <div className="d-flex flex-wrap gap-2">
                        {chaturl ?
                            <a className="btn btn-primary" href={chatLink(chaturl, g.id)}>{t('openchat')}</a> :
                            <button type="button" className="btn btn-primary"
                                    onClick={() => safely(() => openConversation(g.id))}>{t('openchat')}</button>}
                        {g.isowner ?
                            <button type="button" className="btn btn-outline-secondary" aria-expanded={open}
                                    onClick={onToggle}>{t('manage')}</button> : null}
                        {!g.iscourseroom ?
                            <button type="button" className="btn btn-outline-secondary"
                                    onClick={() => confirmThen(t('leavegroup'), t('leaveconfirm'),
                                        () => host.call('local_nttchat_leave_group', {groupid: g.id}))}>
                                {t('leavegroup')}</button> : null}
                    </div>
                </div>

                {g.isowner && open ?
                    <div className="mt-3 pt-3 border-top" data-region="manage">
                        <div className="mb-3">
                            <label className="form-label" htmlFor={`nttchat-rename-${g.id}`}>{t('groupname')}</label>
                            <div className="d-flex gap-2">
                                <input type="text" id={`nttchat-rename-${g.id}`} className="form-control" maxLength={100}
                                       value={name} onChange={(event) => setName(event.target.value)}/>
                                <button type="button" className="btn btn-primary" onClick={() => safely(async() => {
                                    await host.call('local_nttchat_rename_group', {groupid: g.id, name: name.trim()});
                                    await reload();
                                })}>{t('save')}</button>
                            </div>
                        </div>
                        <div className="mb-3">
                            <div className="form-label">{t('members')}</div>
                            <ul className="list-unstyled mb-0">
                                {g.members.map((m) => (
                                    <li className="d-flex align-items-center justify-content-between py-1" key={m.id}>
                                        <span className="d-flex align-items-center gap-2">
                                            <Photo url={m.profileimageurlsmall}/>
                                            <span>{m.fullname}</span>
                                            {m.isowner ? <span className="badge bg-primary">{t('owner')}</span> : null}
                                        </span>
                                        {!m.isowner ?
                                            <button type="button" className="btn btn-sm btn-outline-danger"
                                                    onClick={() => confirmThen(t('remove'), t('removeconfirm', m.fullname),
                                                        () => host.call('local_nttchat_remove_member',
                                                            {groupid: g.id, userid: m.id}))}>
                                                {t('remove')}</button> : null}
                                    </li>
                                ))}
                            </ul>
                        </div>
                        <div className="mb-3">
                            <UserSearch inputId={`nttchat-add-${g.id}`} label={t('searchmembers')}
                                        placeholder={t('searchplaceholder')} actionLabel={t('add')} exclude={memberIds}
                                        onPick={(u) => safely(async() => {
                                            await host.call('local_nttchat_add_members', {groupid: g.id, userids: [u.id]});
                                            await reload();
                                        })}/>
                        </div>
                        <button type="button" className="btn btn-outline-danger"
                                onClick={() => confirmThen(t('deletegroup'), t('deleteconfirm'),
                                    () => host.call('local_nttchat_delete_group', {groupid: g.id}))}>
                            {t('deletegroup')}</button>
                    </div> : null}
            </div>
        </article>
    );
}

function GroupsRoot({chaturl}: {chaturl: string}) {
    const {host, t} = useEnv();
    const safely = useSafely();
    const [groups, setGroups] = useState<Group[] | null>(null);
    const [openManage, setOpenManage] = useState<Set<number>>(new Set());
    const [creating, setCreating] = useState(false);
    const [name, setName] = useState('');
    const [selected, setSelected] = useState<Map<number, User>>(new Map());
    const [resetKey, setResetKey] = useState(0);
    const [filter, setFilter] = useState('');
    const nameBox = useRef<HTMLInputElement>(null);
    const openConversation = useOpenConversation(chaturl);

    const load = useCallback(async() => {
        const result = await host.call('local_nttchat_get_groups');
        const list = result.groups as Group[];
        setGroups(list);
        // Nhóm không còn (đã rời / giải tán) thì bỏ khỏi tập đang mở khung quản lý.
        setOpenManage((previous) => new Set([...previous].filter((id) => list.some((g) => g.id === id))));
    }, [host]);

    useEffect(() => {
        safely(load);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (creating) {
            nameBox.current?.focus();
        }
    }, [creating]);

    const toggleManage = (id: number) => setOpenManage((previous) => {
        const next = new Set(previous);
        if (!next.delete(id)) {
            next.add(id);
        }
        return next;
    });

    const submitCreate = () => safely(async() => {
        if (selected.size === 0) {
            throw new Error(t('needmembers'));
        }
        const result = await host.call('local_nttchat_create_group', {
            name: name.trim(),
            memberids: [...selected.keys()],
        });
        if (chaturl) {
            window.location.assign(chatLink(chaturl, result.id));
            return;
        }
        // Không có trang chat: ở lại trang, dọn biểu mẫu, tải lại danh sách rồi mở ngăn kéo lõi.
        setCreating(false);
        setName('');
        setSelected(new Map());
        setResetKey((key) => key + 1);
        await load();
        await openConversation(result.id);
    });

    const needle = normalise(filter);
    const visibleGroups = (groups || []).filter((g) => !needle || normalise(g.name).includes(needle));
    const noMatches = needle !== '' && groups !== null && groups.length > 0 && visibleGroups.length === 0;

    const selectedIds = useMemo(() => new Set(selected.keys()), [selected]);

    return (
        <div className="local-nttchat" data-region="nttchat-page">
            <p className="text-muted">{t('pageintro')}</p>

            <section className="card mb-4" data-region="direct">
                <div className="card-body">
                    <h2 className="h5">{t('directmessage')}</h2>
                    <p className="text-muted small mb-2">{t('directmessagehelp')}</p>
                    <UserSearch inputId="nttchat-direct-search" label={t('directmessage')} labelHidden
                                placeholder={t('searchplaceholder')} actionLabel={t('sendmessage')}
                                onPick={(u) => safely(async() => {
                                    if (!chaturl) {
                                        await host.startDirectInDrawer(u.id);
                                        return;
                                    }
                                    const opened = await host.call('local_nttchat_open_direct', {userid: u.id});
                                    window.location.assign(chatLink(chaturl, opened.conversationid));
                                })}/>
                </div>
            </section>

            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <h2 className="h5 mb-0">{t('yourgroups')}</h2>
                <button type="button" className="btn btn-primary" aria-expanded={creating}
                        onClick={() => setCreating((open) => !open)}>{t('creategroup')}</button>
            </div>

            {creating ?
                <section className="card mb-4" data-region="create">
                    <div className="card-body">
                        <h3 className="h6">{t('newgroup')}</h3>
                        <div className="mb-3">
                            <label className="form-label" htmlFor="nttchat-create-name">{t('groupname')}</label>
                            <input type="text" id="nttchat-create-name" className="form-control" maxLength={100}
                                   autoComplete="off" ref={nameBox} value={name} placeholder={t('groupnameplaceholder')}
                                   onChange={(event) => setName(event.target.value)}/>
                        </div>
                        <div className="mb-3">
                            <UserSearch inputId="nttchat-create-search" label={t('searchmembers')} clearKey={resetKey}
                                        placeholder={t('searchplaceholder')} actionLabel={t('add')} exclude={selectedIds}
                                        onPick={(u) => setSelected((previous) => new Map(previous).set(u.id, u))}/>
                        </div>
                        <div className="mb-3">
                            <div className="form-label">{t('selectedmembers')}</div>
                            <div className="d-flex flex-wrap gap-2" aria-live="polite">
                                {selected.size === 0 ?
                                    <span className="text-muted small">{t('nomembersselected')}</span> :
                                    [...selected.values()].map((u) => (
                                        <span className="nttchat-chip" key={u.id}>
                                            <span>{u.fullname}</span>
                                            <button type="button" className="btn btn-sm btn-link p-0"
                                                    aria-label={`${t('remove')}: ${u.fullname}`}
                                                    onClick={() => setSelected((previous) => {
                                                        const next = new Map(previous);
                                                        next.delete(u.id);
                                                        return next;
                                                    })}>×</button>
                                        </span>
                                    ))}
                            </div>
                        </div>
                        <div className="d-flex gap-2">
                            <button type="button" className="btn btn-primary" onClick={submitCreate}>{t('creategroup')}</button>
                            <button type="button" className="btn btn-outline-secondary" onClick={() => {
                                setCreating(false);
                                setName('');
                                setSelected(new Map());
                                setResetKey((key) => key + 1);
                            }}>{t('cancel')}</button>
                        </div>
                    </div>
                </section> : null}

            <div className="mb-3">
                <label htmlFor="nttchat-filter-groups" className="form-label">{t('filtergroups')}</label>
                <input id="nttchat-filter-groups" type="search" className="form-control" value={filter}
                       autoComplete="off" onChange={(event) => setFilter(event.target.value)}/>
                <p className="text-muted mt-2 mb-0" role="status" aria-live="polite">{noMatches ? t('filtergroupsnomatches') : ''}</p>
            </div>

            <div data-region="groups">
                {visibleGroups.map((g) => (
                    <GroupCard key={g.id} group={g} chaturl={chaturl} open={openManage.has(g.id)}
                               onToggle={() => toggleManage(g.id)} reload={load}/>
                ))}
            </div>
            {groups !== null && groups.length === 0 ? <p className="text-muted" data-region="empty">{t('nogroups')}</p> : null}
        </div>
    );
}

export const createGroupsApp = (host: Host, props: GroupsProps, t: Translate) => (
    <EnvContext.Provider value={{host, t, locale: props.lang || undefined}}>
        <GroupsRoot chaturl={props.chaturl}/>
    </EnvContext.Provider>
);
