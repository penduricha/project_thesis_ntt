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
 * Optional, client-side filter for the existing group cards.
 * The legacy groups module retains ownership of all card content and actions.
 *
 * @module local_nttchat/GroupFilter
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useState} from 'react';

type Props = {
    label: string;
    nomatches: string;
};

const normalise = (value: string): string => value.toLocaleLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();

/** Filter only the cards already loaded by groups.js; no extra request is made. */
export default function GroupFilter({label, nomatches}: Props) {
    const [query, setQuery] = useState('');
    const [empty, setEmpty] = useState(false);

    useEffect(() => {
        const list = document.querySelector<HTMLElement>('[data-region="nttchat-page"] [data-region="groups"]');
        if (!list) {
            return;
        }

        const apply = () => {
            const cards = Array.from(list.querySelectorAll<HTMLElement>('[data-region="group"]'));
            const needle = normalise(query);
            let matched = 0;
            cards.forEach((card) => {
                const name = card.querySelector('[data-region="group-name"]')?.textContent || '';
                const visible = !needle || normalise(name).includes(needle);
                card.hidden = !visible;
                if (visible) {
                    matched++;
                }
            });
            setEmpty(Boolean(needle) && cards.length > 0 && matched === 0);
        };

        // groups.js replaces the list after mutations. Reapply without touching card children or event handlers.
        const observer = new MutationObserver(apply);
        observer.observe(list, {childList: true});
        apply();
        return () => {
            observer.disconnect();
            list.querySelectorAll<HTMLElement>('[data-region="group"]').forEach((card) => {
                card.hidden = false;
            });
        };
    }, [query]);

    return (
        <div className="mb-3">
            <label htmlFor="nttchat-filter-groups" className="form-label">{label}</label>
            <input id="nttchat-filter-groups" type="search" className="form-control" value={query}
                onChange={(event) => setQuery(event.target.value)} autoComplete="off" />
            <p className="text-muted mt-2 mb-0" role="status" aria-live="polite">{empty ? nomatches : ''}</p>
        </div>
    );
}
