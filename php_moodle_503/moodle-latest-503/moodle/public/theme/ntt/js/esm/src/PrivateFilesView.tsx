// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/** Presentation-only expansion for an overflowing private file list.
 * @module theme_ntt/PrivateFilesView
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useState} from 'react';

type Props = {clientId: string; label: string};
export default function PrivateFilesView({clientId, label}: Props) {
    const [overflow, setOverflow] = useState(false);
    const [expanded, setExpanded] = useState(false);

    useEffect(() => {
        const manager = document.getElementById(`filemanager-${clientId}`);
        const content = manager?.querySelector<HTMLElement>('.fp-content');
        if (!manager || !content || document.body.id !== 'page-user-files') {
            return;
        }
        const update = () => setOverflow(content.scrollHeight > content.clientHeight + 1);
        const resize = new ResizeObserver(update);
        const mutation = new MutationObserver(update);
        resize.observe(content);
        mutation.observe(content, {childList: true, subtree: true, attributes: true});
        update();
        return () => {resize.disconnect(); mutation.disconnect();};
    }, [clientId]);

    useEffect(() => {
        const manager = document.getElementById(`filemanager-${clientId}`);
        manager?.classList.toggle('ntt-files-expanded', expanded);
        return () => manager?.classList.remove('ntt-files-expanded');
    }, [clientId, expanded]);

    if (!overflow && !expanded) return null;
    return <button className="ntt-files-expand" type="button" aria-pressed={expanded}
        aria-controls={`filemanager-${clientId}`} onClick={() => setExpanded(value => !value)}>{label}</button>;
}
