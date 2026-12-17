// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Feedback while a navigation link loads the next page (presentation only).
 *
 * Moodle pages are rendered by PHP and start their own JS, so apart from the quiz attempt (theme_ntt/QuizPager) a
 * navigation link still loads the next page the normal way: the server keeps running exactly as before. What changes is
 * what the user sees while waiting. Without this island the page just freezes, then blanks and rebuilds in pieces.
 *
 * Lifecycle (one island per page, mounted from the theme's core/local/toast/wrapper override):
 *  - click on a navigation link (primary / secondary / course index / breadcrumb / paging / activity navigation, same
 *    origin, plain left click, not a toggle or an action) -> a thin progress bar and a transparent shield that disables the
 *    page straight away (no double navigation), then, if the server takes longer than 300 ms, a skeleton with a spinner
 *    over the main region. Fast navigations show nothing but the bar.
 *  - pageshow (back/forward cache), Escape, or 8 s without the page being replaced (download, cancelled "leave page?"
 *    prompt, ...) -> everything is removed again.
 *  - unmount -> listeners and timers are released.
 * It does nothing on the quiz attempt page (the pager there handles it), when a form has unsaved changes (the browser may
 * ask to confirm leaving), for modified clicks / new tabs / downloads / hash links, and for links that other scripts handle
 * (they call preventDefault).
 *
 * @module theme_ntt/NavLoading
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

type Phase = 'idle' | 'bar' | 'full';

const SKELETON_AFTER = 300;
const GIVE_UP_AFTER = 8000;

// Where navigation links live (menus, course index, breadcrumb, paging) plus the links that open an activity or a course.
// Other links in page content are left alone: many of them open files or other applications.
const NAV_AREA = [
    '.navbar', '.primary-navigation', '.secondary-navigation', '.tertiary-navigation', '#courseindex', '.courseindex',
    '#page-navbar', '.breadcrumb', '.activity-navigation', '.pagination', '.paging', '.block_navigation', '.block_settings',
    '#mod_quiz_navblock', 'a.aalink', '.course-card',
].join(', ');
// Controls that open menus, modals or collapse sections instead of going to another page.
const NOT_A_PAGE_LINK = '[data-bs-toggle], [data-toggle], [data-action], [data-modal], [role="button"], [aria-haspopup="true"], [aria-expanded]';
// Addresses that answer with a file, a redirect to another application or a web service.
const NOT_A_PAGE_PATH = /\/(?:pluginfile|draftfile|tokenpluginfile)\.php|\/webservice\/|\/lib\/|\/mod\/(?:resource|url|scorm|lti|imscp)\//;
const NOT_A_PAGE_QUERY = /(?:^|&)(?:download|dataformat|export|exportformat)=/;

const pageLink = (event: MouseEvent): HTMLAnchorElement | null => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
        return null;
    }
    const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]') ?? null;
    if (!link || !link.closest(NAV_AREA) || link.matches(NOT_A_PAGE_LINK) || link.hasAttribute('download')) {
        return null;
    }
    if (link.target && link.target !== '_self') {
        return null;
    }
    const url = new URL(link.href, window.location.href);
    if (!/^https?:$/.test(url.protocol) || url.origin !== window.location.origin) {
        return null;
    }
    const here = window.location;
    if (url.pathname === here.pathname && url.search === here.search && (url.hash || link.getAttribute('href')?.startsWith('#'))) {
        return null; // Only moves inside the page.
    }
    if (NOT_A_PAGE_PATH.test(url.pathname) || NOT_A_PAGE_QUERY.test(url.search.slice(1))) {
        return null;
    }
    return link;
};

// The browser may ask "leave this page?" for a form with unsaved changes; then the page must stay usable.
const hasUnsavedForm = () => !!document.querySelector('form[data-form-dirty="true"]');

const mainRegion = () => document.querySelector<HTMLElement>('#region-main [role="main"]') ?? document.querySelector<HTMLElement>('[role="main"]');

function Skeleton({label}: {label: string}) {
    return (
        <div className="ntt-skeleton" aria-hidden="true">
            <div className="ntt-skeleton__sticky">
                <div className="ntt-skeleton__status">
                    <span className="ntt-skeleton__spinner" />
                    <span>{label}</span>
                </div>
                <span className="ntt-skeleton__line ntt-skeleton__line--title" />
                <span className="ntt-skeleton__line" />
                <span className="ntt-skeleton__line ntt-skeleton__line--short" />
                <div className="ntt-skeleton__grid">
                    {[0, 1, 2].map(item => (
                        <div className="ntt-skeleton__card" key={item}>
                            <span className="ntt-skeleton__line ntt-skeleton__line--short" />
                            <span className="ntt-skeleton__line" />
                            <span className="ntt-skeleton__line" />
                            <span className="ntt-skeleton__line ntt-skeleton__line--short" />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

export default function NavLoading() {
    const root = useRef<HTMLDivElement>(null);
    const [phase, setPhase] = useState<Phase>('idle');
    const [main, setMain] = useState<HTMLElement | null>(null);
    const [label, setLabel] = useState('');

    useEffect(() => {
        if (document.body.id === 'page-mod-quiz-attempt') {
            return undefined; // The quiz pager owns navigation inside the attempt.
        }
        setLabel(root.current?.closest<HTMLElement>('.ntt-navloading-host')?.dataset.loadingLabel || '');

        const timers: number[] = [];
        const stop = () => {
            timers.splice(0).forEach(timer => window.clearTimeout(timer));
            setPhase('idle');
            setMain(null);
        };
        const start = () => {
            stop();
            setPhase('bar');
            timers.push(window.setTimeout(() => {
                const region = mainRegion();
                if (region) {
                    setMain(region);
                    setPhase('full');
                }
            }, SKELETON_AFTER));
            timers.push(window.setTimeout(stop, GIVE_UP_AFTER));
        };

        const onClick = (event: MouseEvent) => {
            if (!pageLink(event) || hasUnsavedForm()) {
                return;
            }
            // Other scripts (menus, modals, ajax links) decide in their own click handlers whether to take the click:
            // look again once every handler has run.
            window.setTimeout(() => {
                if (!event.defaultPrevented) {
                    start();
                }
            }, 0);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                stop();
            }
        };

        document.addEventListener('click', onClick);
        document.addEventListener('keydown', onKeyDown);
        window.addEventListener('pageshow', stop);
        return () => {
            document.removeEventListener('click', onClick);
            document.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('pageshow', stop);
            stop();
        };
    }, []);

    // The main region is marked busy (for assistive technology and for the positioning of the skeleton) only while shown.
    useEffect(() => {
        if (!main || phase !== 'full') {
            return undefined;
        }
        main.classList.add('ntt-nav-busy');
        main.setAttribute('aria-busy', 'true');
        return () => {
            main.classList.remove('ntt-nav-busy');
            main.removeAttribute('aria-busy');
        };
    }, [main, phase]);

    return (
        <div ref={root} className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
            {phase !== 'idle' ? label : ''}
            {phase !== 'idle' && createPortal(<div className="ntt-nav-shield" aria-hidden="true" />, document.body)}
            {phase !== 'idle' && createPortal(<div className="ntt-nav-progress" aria-hidden="true" />, document.body)}
            {phase === 'full' && main && createPortal(<Skeleton label={label} />, main)}
        </div>
    );
}
