// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Confirmation dialog, sliding down from the top, shown when a "Log out" link is clicked.
 *
 * Moodle's link (with its sesskey) is left untouched: the island only holds the click and follows that same address once
 * the user confirms. Without this script the link logs out at once, exactly as before. A native <dialog> gives the focus
 * trap, the Escape key and an inert page behind it.
 *
 * @module theme_ntt/LogoutDialog
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

const LINK = 'a[href*="/login/logout.php?"]';
const CLOSE_MS = 180;

const DEFAULT_STRINGS = {
    title: 'Confirm',
    text: 'Do you really want to log out?',
    cancel: 'Cancel',
    confirm: 'Log out',
};

export default function LogoutDialog({strings}: {strings?: Partial<typeof DEFAULT_STRINGS>}) {
    const t = {...DEFAULT_STRINGS, ...strings};
    const dialog = useRef<HTMLDialogElement>(null);
    const opener = useRef<HTMLElement | null>(null);
    const [href, setHref] = useState('');
    const [closing, setClosing] = useState(false);
    const [host, setHost] = useState<HTMLElement | null>(null);

    useEffect(() => {
        const el = document.createElement('div');
        document.body.append(el);
        setHost(el);
        return () => el.remove();
    }, []);

    useEffect(() => {
        if (!host) return;
        const onClick = (event: MouseEvent) => {
            const link = (event.target as Element).closest?.<HTMLAnchorElement>(LINK);
            // Modified clicks (new tab, new window) keep their browser meaning.
            if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            if (!dialog.current?.showModal) return;
            event.preventDefault();
            opener.current = link;
            setHref(link.href);
            setClosing(false);
            if (!dialog.current.open) dialog.current.showModal();
        };
        // Coming back with the Back button can restore the page with the dialog still open.
        const onShow = () => dialog.current?.close();
        document.addEventListener('click', onClick, true);
        window.addEventListener('pageshow', onShow);
        return () => {
            document.removeEventListener('click', onClick, true);
            window.removeEventListener('pageshow', onShow);
        };
    }, [host]);

    useEffect(() => {
        if (!closing) return;
        const timer = window.setTimeout(() => {
            dialog.current?.close();
            setClosing(false);
            // The link sits in the user menu, which has closed by now: give the focus back to the menu button.
            const link = opener.current;
            const target = link?.offsetParent ? link : document.querySelector<HTMLElement>('#user-menu-toggle');
            target?.focus();
        }, CLOSE_MS);
        return () => window.clearTimeout(timer);
    }, [closing]);

    if (!host) return null;

    return createPortal(
        <dialog ref={dialog} className={closing ? 'ntt-logout is-closing' : 'ntt-logout'}
            aria-labelledby="ntt-logout-title" aria-describedby="ntt-logout-text"
            onCancel={event => {
                event.preventDefault();
                setClosing(true);
            }}
            onClick={event => event.target === event.currentTarget && setClosing(true)}>
            <div className="ntt-logout__panel">
                <h2 className="ntt-logout__title" id="ntt-logout-title">{t.title}</h2>
                <p className="ntt-logout__text" id="ntt-logout-text">{t.text}</p>
                <div className="ntt-logout__actions">
                    <button type="button" className="btn btn-secondary" autoFocus onClick={() => setClosing(true)}>
                        {t.cancel}
                    </button>
                    <button type="button" className="btn btn-primary" onClick={() => window.location.assign(href)}>
                        {t.confirm}
                    </button>
                </div>
            </div>
        </dialog>,
        host,
    );
}
