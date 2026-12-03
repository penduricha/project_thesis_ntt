// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Read-only React enhancement for the Moodle course index drawer.
 * Moodle owns the actual navigation, tree, focus, editing and drawer state.
 *
 * @module theme_ntt/DrawerCurrent
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useRef, useState} from 'react';

export default function DrawerCurrent() {
    const anchor = useRef<HTMLDivElement>(null);
    const [current, setCurrent] = useState('');
    const [label, setLabel] = useState('');

    useEffect(() => {
        const host = anchor.current?.parentElement;
        const drawer = host?.closest<HTMLElement>('#theme_boost-drawers-courseindex');
        const content = drawer?.querySelector<HTMLElement>('.drawercontent');
        if (!host || !content) {
            return;
        }
        setLabel(host.dataset.drawerCurrentLabel || '');
        const update = () => {
            const item = content.querySelector<HTMLElement>('.courseindex .courseindex-item.pageitem');
            const name = item?.querySelector<HTMLElement>('[data-for="cm_name"], [data-for="section_title"]');
            setCurrent(name?.textContent?.trim() || '');
        };
        const observer = new MutationObserver(update);
        observer.observe(content, {attributes: true, attributeFilter: ['class'], childList: true, characterData: true, subtree: true});
        update();
        return () => observer.disconnect();
    }, []);

    return <div ref={anchor}>{current && label && <p className="ntt-drawer-current"><span>{label}:</span> <strong>{current}</strong></p>}</div>;
}
