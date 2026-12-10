// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Shows Moodle's flash notifications ("Bookmark deleted.", "Post added.", ...) as toasts in the top-right corner.
 *
 * One instance is mounted per notification by the theme override of core/notification_base, which places a host element
 * right after the server-rendered `.alert`. Only alerts inside #user-notifications (the flash/session area) are
 * turned into toasts; inline alerts elsewhere on a page (empty states, form warnings) are left untouched.
 *
 * Moodle keeps the message: the toast clones the alert's nodes, the original alert is only hidden (and removed when the
 * toast is dismissed). Success and info toasts hide themselves after a few seconds (CSS timer bar, paused on hover or
 * keyboard focus, and never running for people who prefer reduced motion). Warnings and errors stay until dismissed.
 * Without this script, or when it fails to load, the original alert is shown inline, aligned with the page content.
 *
 * @module theme_ntt/AlertToast
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {createPortal} from 'react-dom';

type Kind = 'success' | 'info' | 'warning' | 'danger';
type Item = {kind: Kind; nodes: Node[]; order: number};

const STACK_ID = 'ntt-toast-stack';
// Seconds before a toast hides itself; warnings and errors are not listed, so they stay.
const AUTO_HIDE: Partial<Record<Kind, number>> = {success: 8, info: 10};

const kindOf = (alert: Element): Kind => {
    if (alert.classList.contains('alert-success')) return 'success';
    if (alert.classList.contains('alert-danger')) return 'danger';
    if (alert.classList.contains('alert-warning')) return 'warning';
    return 'info';
};

const getStack = (label: string): HTMLElement => {
    let stack = document.getElementById(STACK_ID);
    if (!stack) {
        stack = document.createElement('div');
        stack.id = STACK_ID;
        stack.className = 'ntt-toast-stack';
        stack.setAttribute('role', 'region');
        if (label) stack.setAttribute('aria-label', label);
        document.body.append(stack);
    }
    return stack;
};

// 20x20 icons that follow the text colour (currentColor), so they work in light and dark mode.
const ICONS: Record<Kind, ReactNode> = {
    success: <path d="M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm4.1 6.6-4.7 5.2a.9.9 0 0 1-1.3.04L5.9 11.1a.9.9 0 1 1 1.3-1.3l1.5 1.5 4.1-4.5a.9.9 0 0 1 1.3 1.3Z" />,
    info: <path d="M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm.9 12.6a.9.9 0 0 1-1.8 0V9.4a.9.9 0 0 1 1.8 0v4.7ZM10 7.3a1.05 1.05 0 1 1 0-2.1 1.05 1.05 0 0 1 0 2.1Z" />,
    warning: <path d="M8.7 2.9a1.5 1.5 0 0 1 2.6 0l6.6 11.6a1.5 1.5 0 0 1-1.3 2.2H3.4a1.5 1.5 0 0 1-1.3-2.2L8.7 2.9Zm2.2 4.7a.9.9 0 0 0-1.8 0v3.4a.9.9 0 0 0 1.8 0V7.6ZM10 15a1.05 1.05 0 1 0 0-2.1 1.05 1.05 0 0 0 0 2.1Z" />,
    danger: <path d="M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm3.1 10.3a.9.9 0 1 1-1.3 1.3L10 11.3l-1.8 1.8a.9.9 0 1 1-1.3-1.3L8.7 10 6.9 8.2a.9.9 0 1 1 1.3-1.3L10 8.7l1.8-1.8a.9.9 0 1 1 1.3 1.3L11.3 10l1.8 1.8Z" />,
};

type ToastProps = {item: Item; dismissLabel: string; onDismiss: () => void};

function Toast({item, dismissLabel, onDismiss}: ToastProps) {
    const body = useRef<HTMLDivElement>(null);
    const seconds = AUTO_HIDE[item.kind];

    // The message is copied from Moodle's own (already cleaned) markup, never rebuilt from strings.
    useEffect(() => {
        body.current?.replaceChildren(...item.nodes.map(node => node.cloneNode(true)));
    }, [item]);

    return (
        <div
            className={`alert alert-${item.kind} ntt-toast`}
            role={item.kind === 'danger' || item.kind === 'warning' ? 'alert' : 'status'}
            style={{order: item.order}}
            onKeyDown={event => { if (event.key === 'Escape') onDismiss(); }}
        >
            <svg className="ntt-toast__icon" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false" fill="currentColor">
                {ICONS[item.kind]}
            </svg>
            <div className="ntt-toast__body" ref={body} />
            <button type="button" className="btn-close ntt-toast__close" aria-label={dismissLabel} onClick={onDismiss} />
            {seconds && (
                <span className="ntt-toast__timer" style={{animationDuration: `${seconds}s`}} onAnimationEnd={onDismiss} aria-hidden="true" />
            )}
        </div>
    );
}

export default function AlertToast() {
    const root = useRef<HTMLSpanElement>(null);
    const source = useRef<HTMLElement | null>(null);
    const [item, setItem] = useState<Item | null>(null);
    const [stack, setStack] = useState<HTMLElement | null>(null);
    const [dismissLabel, setDismissLabel] = useState('');

    useEffect(() => {
        const host = root.current?.closest<HTMLElement>('.ntt-alert-host');
        const alert = host?.previousElementSibling;
        if (!host || !(alert instanceof HTMLElement) || !alert.matches('.alert') || !alert.closest('#user-notifications')) return;

        const nodes = Array.from(alert.childNodes).filter(node => !(node instanceof HTMLElement && node.matches('.btn-close')));
        if (!nodes.some(node => (node.textContent || '').trim())) return;

        source.current = alert;
        alert.classList.add('ntt-alert-toasted');
        setDismissLabel(host.dataset.dismissLabel || '');
        setStack(getStack(host.dataset.regionLabel || ''));
        // Toasts mount in whatever order the modules load: keep the order Moodle printed the alerts in.
        const order = Array.from(document.querySelectorAll('#user-notifications > .alert')).indexOf(alert);
        setItem({kind: kindOf(alert), nodes, order});
        return () => {
            alert.classList.remove('ntt-alert-toasted');
            setItem(null);
        };
    }, []);

    const dismiss = () => {
        source.current?.remove();
        source.current = null;
        setItem(null);
    };

    return (
        <span ref={root}>
            {item && stack ? createPortal(<Toast item={item} dismissLabel={dismissLabel} onDismiss={dismiss} />, stack) : null}
        </span>
    );
}
