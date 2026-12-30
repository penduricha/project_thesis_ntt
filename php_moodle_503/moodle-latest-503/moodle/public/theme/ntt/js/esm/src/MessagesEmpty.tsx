// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Messages page (message/index.php): the small things the page needs that CSS cannot supply.
 *
 *  1. What the right-hand side says while no conversation is open. Moodle leaves that pane blank until the person picks a
 *     conversation, so a first-time visitor has nothing to read. One short message there: what to do, and a button that does what
 *     clicking Moodle's own search box does.
 *  2. A way back on a phone. The theme shows one pane at a time on a narrow screen (list, or the open conversation). Moodle only
 *     draws its own back button on a conversation opened from a link; one opened from the list has none, because on a wide screen
 *     the list stays beside it. So on a phone React adds a back button, marked with the attribute Moodle's own back buttons carry
 *     (data-route-back): Moodle's page script handles the click exactly as it does for its own.
 *  3. Moodle's template marks the whole messaging region aria-hidden="true" and, on this page (which has no drawer to open), never
 *     removes it: a screen reader finds an empty page. The attribute is removed while the script runs and put back on unmount.
 *
 * Nothing of Moodle's is moved, replaced or listened to. React owns two empty elements it adds to the right-hand pane and removes
 * again on unmount (plus a class on <body>, so the theme knows the back button exists before it hides the list). Which of them
 * shows is decided by theme CSS from Moodle's own state (a view is "open" when Moodle removes .hidden from it), so there is nothing
 * to keep in sync. Without this script the page is Moodle's, with the theme's layout and no message and no phone back button (the
 * theme then leaves the phone layout as Moodle has it, so nobody is stranded).
 *
 * @module theme_ntt/MessagesEmpty
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useMemo, useState} from 'react';
import {createPortal} from 'react-dom';

/** Every user-visible word. The theme passes them in from its language files; these are the English fallbacks. */
export const DEFAULT_STRINGS = {
    title: 'Select a conversation',
    text: 'Pick a conversation from the list, or search for a person to start a new one.',
    action: 'Find people',
    back: 'Back to Messages',
};

export type Strings = typeof DEFAULT_STRINGS;

/** The search box of the conversation list: the first text field in the list's header (the other one is for results). */
const SEARCH = '[data-region="panel-header-container"] input[type="text"]';

/**
 * Do what a click in Moodle's search box does: Moodle swaps the list's header for its search header and puts the cursor in the
 * field there. It has to wait until the click on our button is over: a handler Moodle attaches to the whole page moves the focus
 * back to whatever was clicked, which would undo ours.
 */
function startSearch(app: HTMLElement) {
    window.setTimeout(() => {
        const input = app.querySelector<HTMLInputElement>(SEARCH);
        input?.focus();
        input?.click();
    }, 0);
}

/**
 * Moodle answers "back" by putting the cursor in the list's search box. On a phone that opens the keyboard over the list the person
 * came back to see, so hand the focus to the list's first section header instead (where Moodle itself puts it on page load).
 */
function settleFocus(app: HTMLElement) {
    window.setTimeout(() => {
        const active = document.activeElement;
        if (active instanceof HTMLInputElement && active.matches(SEARCH)) {
            active.blur();
            app.querySelector<HTMLElement>('.overview-section-toggle')?.focus({preventScroll: true});
        }
    }, 0);
}

type Mounted = {empty: HTMLElement; back: HTMLElement; app: HTMLElement};

function Message({strings, app}: {strings: Strings; app: HTMLElement}) {
    const canSearch = app.querySelector(SEARCH) !== null;
    return (
        <div className="ntt-msg-empty">
            <span className="ntt-msg-empty__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="32" height="32" focusable="false">
                    <path
                        d="M7.9 20A9 9 0 1 0 4 16.1L2.5 21.5z"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                    <circle cx="8.5" cy="12" r="1.1" fill="currentColor" />
                    <circle cx="12.5" cy="12" r="1.1" fill="currentColor" />
                    <circle cx="16.5" cy="12" r="1.1" fill="currentColor" />
                </svg>
            </span>
            <h2 className="ntt-msg-empty__title">{strings.title}</h2>
            <p className="ntt-msg-empty__text">{strings.text}</p>
            {canSearch && (
                <button
                    type="button"
                    className="btn btn-outline-primary ntt-msg-empty__action"
                    onClick={() => startSearch(app)}
                >
                    {strings.action}
                </button>
            )}
        </div>
    );
}

function Back({label, app}: {label: string; app: HTMLElement}) {
    return (
        <a href="#" role="button" className="ntt-msg-back" data-route-back="" onClick={() => settleFocus(app)}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{label}</span>
        </a>
    );
}

export default function MessagesEmpty(props: {strings?: Partial<Strings>}) {
    const strings = useMemo<Strings>(() => ({...DEFAULT_STRINGS, ...props.strings}), [props.strings]);
    const [mounted, setMounted] = useState<Mounted | null>(null);

    useEffect(() => {
        const app = document.querySelector<HTMLElement>('[data-region="message-index"]');
        // The right-hand column is the one that holds the conversation's header, body and footer.
        const pane = app?.querySelector<HTMLElement>('[data-region="body-container"]')?.parentElement;
        if (!app || !pane) {
            return;
        }
        const empty = document.createElement('div');
        empty.className = 'ntt-msg-empty-slot';
        pane.append(empty);
        const back = document.createElement('div');
        back.className = 'ntt-msg-back-slot';
        pane.prepend(back);
        document.body.classList.add('ntt-msg-on');
        const hidden = app.getAttribute('aria-hidden');
        if (hidden === 'true') {
            app.removeAttribute('aria-hidden');
        }
        setMounted({empty, back, app});

        return () => {
            empty.remove();
            back.remove();
            document.body.classList.remove('ntt-msg-on');
            if (hidden !== null) {
                app.setAttribute('aria-hidden', hidden);
            }
            setMounted(null);
        };
    }, []);

    if (!mounted) {
        return null;
    }
    return (
        <>
            {createPortal(<Message strings={strings} app={mounted.app} />, mounted.empty)}
            {createPortal(<Back label={strings.back} app={mounted.app} />, mounted.back)}
        </>
    );
}
