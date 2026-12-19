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
 * Bảng chi tiết hội thoại: thành viên, đổi tên, thêm/xoá thành viên, rời hoặc giải tán nhóm.
 *
 * @module     local_nttchat/chat/DetailsPanel
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useCallback, useEffect, useRef, useState} from 'react';
import {type Conversation, type Group, type User, TYPE_DIRECT} from '../types';
import {IconClose} from '../ui/icons';
import {PeoplePicker} from '../ui/PeoplePicker';
import {Avatar, useEnv, useSafely} from '../ui/shared';
import type {ChatStore} from './store';

interface Props {
    store: ChatStore;
    conversation: Conversation;
    onClose: () => void;
}

/** Khung thông tin bên phải: chi tiết chat đơn, hoặc nhóm (đổi tên, thành viên, rời / giải tán). */
export function DetailsPanel({store, conversation: c, onClose}: Props) {
    const {host, t} = useEnv();
    const safely = useSafely();
    const [group, setGroup] = useState<Group | null>(null);
    const [name, setName] = useState('');
    const [picker, setPicker] = useState(false);
    const cid = c.id;
    const direct = c.type === TYPE_DIRECT;
    const alive = useRef(true);
    const fallback = useRef(c);
    fallback.current = c;

    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
        };
    }, []);

    const load = useCallback(async() => {
        try {
            const result = await host.call('local_nttchat_get_groups');
            if (!alive.current) {
                return;
            }
            const found = (result.groups as Group[]).find((x) => x.id === cid);
            // Nhóm không do plugin quản lý (ví dụ core_group của Moodle): chỉ hiện thông tin cơ bản.
            const base = fallback.current;
            const g = found || {id: cid, name: base.name, membercount: base.membercount, members: [], isowner: false,
                iscourseroom: false, external: true};
            setGroup(g);
            setName(g.name);
        } catch (error) {
            host.notifyError(error);
        }
    }, [host, cid]);

    useEffect(() => {
        setGroup(null);
        if (!direct) {
            load();
        }
    }, [cid, direct, load]);

    const reload = async() => {
        await store.refreshAfterGroupChange();
        await load();
    };

    const head = (title: string) => (
        <div className="nttchat-details__head">
            <strong>{title}</strong>
            <button type="button" className="nttchat-iconbtn" aria-label={t('cancel')} onClick={onClose}><IconClose/></button>
        </div>
    );

    if (direct) {
        return (
            <aside className="nttchat-details" data-region="details">
                {head(t('chatdetails'))}
                <div className="nttchat-details__hero">
                    <Avatar name={c.name} url={c.image} size="l"/>
                    <strong>{c.name}</strong>
                    {c.online ? <span className="nttchat-muted">{t('chatonline')}</span> : null}
                </div>
                <div className="nttchat-details__actions">
                    <a className="btn btn-outline-primary" href={`${host.wwwroot}/user/view.php?id=${c.otherId}`}>{c.name}</a>
                </div>
            </aside>
        );
    }

    if (!group) {
        return <aside className="nttchat-details" data-region="details">{head(t('chatgroupdetails'))}</aside>;
    }

    const manage = group.isowner && !group.iscourseroom;
    const leaveOrDelete = async(method: 'local_nttchat_leave_group' | 'local_nttchat_delete_group', title: string, q: string) => {
        if (await host.confirm(title, q, title, method === 'local_nttchat_delete_group')) {
            await safely(() => store.leaveOrDelete(method, cid));
        }
    };

    return (
        <aside className="nttchat-details" data-region="details">
            {head(t('chatgroupdetails'))}
            <div className="nttchat-details__hero">
                <Avatar name={group.name} size="l" group/>
                <strong>{group.name}</strong>
                <span className="nttchat-muted">{t('membercount', group.membercount)}</span>
                {group.iscourseroom ? <span className="nttchat-tag">{t('courseroom')}</span> : null}
            </div>
            {group.iscourseroom ? <p className="nttchat-muted nttchat-details__note">{t('courseroomreadonly')}</p> : null}
            {manage ?
                <form className="nttchat-details__rename" onSubmit={async(event) => {
                    event.preventDefault();
                    const value = name.trim();
                    if (value !== '' && value !== group.name) {
                        await safely(async() => {
                            await host.call('local_nttchat_rename_group', {groupid: cid, name: value});
                            await reload();
                        });
                    }
                }}>
                    <input type="text" name="name" className="form-control" value={name} maxLength={100}
                           aria-label={t('groupname')} onChange={(event) => setName(event.target.value)}/>
                    <button type="submit" className="btn btn-primary">{t('save')}</button>
                </form> : null}
            <div className="nttchat-details__section">
                <div className="nttchat-details__label">
                    <span>{t('members')}</span>
                    {manage ?
                        <button type="button" className="btn btn-sm btn-outline-primary"
                                onClick={() => setPicker(true)}>{t('add')}</button> : null}
                </div>
                <ul className="nttchat-members">
                    {group.members.map((m) => (
                        <li className="nttchat-member" key={m.id}>
                            <Avatar name={m.fullname} url={m.profileimageurlsmall} size="s"/>
                            <span className="nttchat-member__name">{m.fullname}</span>
                            {m.isowner ? <span className="nttchat-tag">{t('owner')}</span> : null}
                            {manage && !m.isowner ?
                                <button type="button" className="nttchat-iconbtn nttchat-iconbtn--sm" title={t('remove')}
                                        aria-label={`${t('remove')}: ${m.fullname}`} onClick={async() => {
                                            if (await host.confirm(t('remove'), t('removeconfirm', m.fullname), t('remove'), true)) {
                                                await safely(async() => {
                                                    await host.call('local_nttchat_remove_member', {groupid: cid, userid: m.id});
                                                    await reload();
                                                });
                                            }
                                        }}><IconClose/></button> : null}
                        </li>
                    ))}
                </ul>
            </div>
            <div className="nttchat-details__actions">
                {!group.iscourseroom && !group.external ?
                    <button type="button" className="btn btn-outline-secondary"
                            onClick={() => leaveOrDelete('local_nttchat_leave_group', t('leavegroup'), t('leaveconfirm'))}>
                        {t('leavegroup')}</button> : null}
                {manage ?
                    <button type="button" className="btn btn-outline-danger"
                            onClick={() => leaveOrDelete('local_nttchat_delete_group', t('deletegroup'), t('deleteconfirm'))}>
                        {t('deletegroup')}</button> : null}
            </div>
            {picker ?
                <PeoplePicker onClose={() => setPicker(false)} options={{
                    title: t('searchmembers'),
                    multiple: true,
                    confirm: t('add'),
                    exclude: group.members.map((m) => m.id),
                    onFound: (users: User[]) => store.rememberUsers(users),
                    onDone: async(users) => {
                        await host.call('local_nttchat_add_members', {groupid: cid, userids: users.map((u) => u.id)});
                        await reload();
                    },
                }}/> : null}
        </aside>
    );
}
