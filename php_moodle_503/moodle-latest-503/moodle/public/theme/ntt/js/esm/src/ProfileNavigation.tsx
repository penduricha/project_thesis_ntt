// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Read-only navigation for the profile categories rendered by Moodle.
 * The original nodes, actions, permissions and contents remain owned by Moodle.
 *
 * @module theme_ntt/ProfileNavigation
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useRef, useState} from 'react';

type Section = {element: HTMLElement; title: string};
type Props = {title: string; hint: string};

export default function ProfileNavigation({title, hint}: Props) {
    const anchor = useRef<HTMLDivElement>(null);
    const [sections, setSections] = useState<Section[]>([]);
    const [lastJump, setLastJump] = useState<HTMLElement | null>(null);

    useEffect(() => {
        const profile = anchor.current?.closest<HTMLElement>('.userprofile');
        const tree = profile?.querySelector<HTMLElement>('.profile_tree');
        if (!tree) {
            return;
        }
        const update = () => {
            const next = Array.from(tree.querySelectorAll<HTMLElement>(':scope > section.node_category'))
                .map(element => ({element, title: element.querySelector<HTMLElement>(':scope > .card-body > h3')?.textContent?.trim() || ''}))
                .filter(section => section.title !== '');
            setSections(next);
        };
        const observer = new MutationObserver(update);
        observer.observe(tree, {childList: true, characterData: true, subtree: true});
        update();
        return () => observer.disconnect();
    }, []);

    const jump = (section: Section) => {
        if (!section.element.isConnected) {
            return;
        }
        setLastJump(section.element);
        const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        section.element.scrollIntoView({behavior: reducedMotion ? 'auto' : 'smooth', block: 'start'});
    };

    return <div ref={anchor}>
        {sections.length > 0 && <nav className="ntt-profile-nav" aria-label={title}>
            <div className="ntt-profile-nav-intro">
                <span className="ntt-profile-nav-icon" aria-hidden="true">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/>
                        <rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>
                    </svg>
                </span>
                <span><strong>{title}</strong><small>{hint}</small></span>
            </div>
            <div className="ntt-profile-nav-links">
                {sections.map((section, index) => <button type="button" key={index} aria-current={lastJump === section.element ? "location" : undefined} onClick={() => jump(section)}>{section.title}</button>)}
            </div>
        </nav>}
    </div>;
}
