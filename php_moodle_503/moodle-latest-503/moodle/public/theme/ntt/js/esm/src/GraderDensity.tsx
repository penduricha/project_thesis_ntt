// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Presentation-only row-density toggle for the Moodle grader report.
 * The server-rendered table, grading forms, sticky headers and actions stay Moodle-owned.
 *
 * @module theme_ntt/GraderDensity
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useRef, useState} from 'react';

export default function GraderDensity() {
    const root = useRef<HTMLSpanElement>(null);
    const [label, setLabel] = useState('');
    const [enabled, setEnabled] = useState(false);
    const [countLabel, setCountLabel] = useState('');
    const [count, setCount] = useState(0);

    useEffect(() => {
        const host = root.current?.closest<HTMLElement>('.ntt-grade-density-host');
        const table = document.querySelector('#user-grades');
        if (document.body.id !== 'page-grade-report-grader-index' || !table) return;
        setLabel(host?.dataset.label || '');
        setCountLabel(host?.dataset.countLabel || '');
        const update = () => setCount(table.querySelectorAll('tr.userrow').length);
        const observer = new MutationObserver(update);
        observer.observe(table, {childList: true, subtree: true});
        update();
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        const table = document.querySelector<HTMLElement>('#page-grade-report-grader-index .gradeparent');
        table?.classList.toggle('ntt-grade-compact', enabled);
        return () => table?.classList.remove('ntt-grade-compact');
    }, [enabled]);

    return <span ref={root} className="ntt-grade-tools">{countLabel && <span className="ntt-grade-count" aria-live="polite">{countLabel}: <strong>{count}</strong></span>}{label && <button type="button" className="ntt-grade-density" aria-pressed={enabled}
        onClick={() => setEnabled(value => !value)}>{label}</button>}</span>;
}
