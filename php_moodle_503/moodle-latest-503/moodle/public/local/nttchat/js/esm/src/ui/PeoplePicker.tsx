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
 * Ô tìm và chọn người dùng (dùng khi nhắn riêng, tạo nhóm, thêm thành viên).
 *
 * @module     local_nttchat/ui/PeoplePicker
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useMemo, useRef, useState} from 'react';
import type {User} from '../types';
import {debounce} from '../util';
import {IconClose} from './icons';
import {Avatar, useEnv} from './shared';

const SEARCH_DELAY = 280;
const SEARCH_MIN = 2;

export interface PickerOptions {
    title: string;
    /** Chọn nhiều người (có nút xác nhận) hay một người (bấm là xong). */
    multiple: boolean;
    /** Có ô nhập tên nhóm. */
    withName?: boolean;
    confirm?: string;
    /** Id người không hiện (đã ở trong nhóm). */
    exclude?: number[];
    onDone: (users: User[], name: string) => Promise<void>;
    /** Gọi với những người tìm thấy (để cửa sổ chat nhớ tên và ảnh). */
    onFound?: (users: User[]) => void;
}

/** Hộp thoại tìm và chọn người, dựng trên <dialog> gốc của trình duyệt (khoá focus, Esc để đóng). */
export function PeoplePicker({options, onClose}: {options: PickerOptions; onClose: () => void}) {
    const {host, t} = useEnv();
    const dialog = useRef<HTMLDialogElement>(null);
    const searchBox = useRef<HTMLInputElement>(null);
    const nameBox = useRef<HTMLInputElement>(null);
    const [query, setQuery] = useState('');
    const [name, setName] = useState('');
    const [found, setFound] = useState<User[] | null>(null);
    const [failed, setFailed] = useState(false);
    /** Đã gõ đủ ký tự nhưng kết quả của chữ đang gõ chưa về. */
    const [searching, setSearching] = useState(false);
    const [chosen, setChosen] = useState<Map<number, User>>(new Map());
    const [busy, setBusy] = useState(false);
    const latest = useRef(0);
    const exclude = useMemo(() => new Set(options.exclude || []), [options.exclude]);
    const onFound = useRef(options.onFound);
    onFound.current = options.onFound;

    useEffect(() => {
        const d = dialog.current as HTMLDialogElement;
        if (!d.open) {
            d.showModal();
        }
        (nameBox.current || searchBox.current)?.focus();
        return () => {
            if (d.open) {
                d.close();
            }
        };
    }, []);

    // `latest` tăng ở MỖI lần gõ (xem onChange), nên kết quả của chữ cũ không bao giờ hiện, kể cả trong lúc chờ debounce.
    const search = useMemo(() => debounce(async(text: string) => {
        const ticket = latest.current;
        if (text.length < SEARCH_MIN) {
            return;
        }
        try {
            const result = await host.call('local_nttchat_search_users', {query: text}, true);
            if (ticket !== latest.current) {
                return;
            }
            setFailed(false);
            setSearching(false);
            setFound(result.users as User[]);
            if (onFound.current) {
                onFound.current(result.users as User[]);
            }
        } catch (error) {
            if (ticket === latest.current) {
                setFailed(true);
                setSearching(false);
            }
        }
    }, SEARCH_DELAY), [host]);

    useEffect(() => () => search.cancel(), [search]);

    const visible = (found || []).filter((u) => !exclude.has(u.id));
    const canConfirm = chosen.size > 0 && (!options.withName || name.trim() !== '') && !busy;

    const run = async(users: User[]) => {
        setBusy(true);
        try {
            await options.onDone(users, name.trim());
            onClose();
        } catch (error) {
            host.notifyError(error);
            setBusy(false);
        }
    };

    const choose = (user: User) => {
        if (!options.multiple) {
            if (!busy) {
                run([user]);
            }
            return;
        }
        setChosen((previous) => {
            const next = new Map(previous);
            next.set(user.id, user);
            return next;
        });
    };

    const unchoose = (id: number) => setChosen((previous) => {
        const next = new Map(previous);
        next.delete(id);
        return next;
    });

    let hint = '';
    if (failed) {
        hint = t('chatloaderror');
    } else if (searching) {
        hint = '';
    } else if (found === null) {
        hint = t('chatpickerempty');
    } else if (visible.length === 0) {
        hint = t('nosearchresults');
    }

    return (
        <dialog className="nttchat-dialog" ref={dialog} aria-label={options.title}
                onClose={onClose} onCancel={(event) => {
                    event.preventDefault();
                    onClose();
                }}>
            <div className="nttchat-dialog__head">
                <h2>{options.title}</h2>
                <button type="button" className="nttchat-iconbtn" aria-label={t('cancel')} onClick={onClose}><IconClose/></button>
            </div>
            <div className="nttchat-dialog__body">
                {options.withName ?
                    <input type="text" className="form-control" maxLength={100} ref={nameBox} value={name}
                           placeholder={t('groupnameplaceholder')} aria-label={t('groupname')}
                           onChange={(e) => setName(e.target.value)}/> : null}
                <input type="search" className="form-control" ref={searchBox} value={query} autoComplete="off"
                       placeholder={t('chatpicker')} aria-label={t('chatpicker')}
                       onChange={(e) => {
                           const text = e.target.value.trim();
                           latest.current++;
                           setQuery(e.target.value);
                           setFound(null);
                           setFailed(false);
                           setSearching(text.length >= SEARCH_MIN);
                           search(text);
                       }}/>
                {options.multiple ?
                    <div className="nttchat-picker__chips">
                        {[...chosen.values()].map((u) => (
                            <span className="nttchat-chip" key={u.id}>
                                {u.fullname}
                                <button type="button" aria-label={t('remove')} onClick={() => unchoose(u.id)}>×</button>
                            </span>
                        ))}
                    </div> : null}
                <p className="nttchat-picker__hint" hidden={hint === ''}>{hint}</p>
                <ul className="nttchat-picker__results">
                    {visible.map((u) => (
                        <li key={u.id}>
                            <button type="button" className="nttchat-picker__row" onClick={() => choose(u)}>
                                <Avatar name={u.fullname} url={u.profileimageurlsmall} size="s"/>
                                <span>{u.fullname}</span>
                                {chosen.has(u.id) ? <span className="nttchat-picker__tick">✓</span> : null}
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
            {options.multiple ?
                <div className="nttchat-dialog__foot">
                    <button type="button" className="btn btn-secondary" onClick={onClose}>{t('cancel')}</button>
                    <button type="button" className="btn btn-primary" disabled={!canConfirm}
                            onClick={() => run([...chosen.values()])}>{options.confirm}</button>
                </div> : null}
        </dialog>
    );
}
