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

    useEffect(() => {
        const host = root.current?.closest<HTMLElement>('.ntt-grade-density-host');
        if (document.body.id === 'page-grade-report-grader-index' && document.querySelector('.gradeparent')) {
            setLabel(host?.dataset.label || '');
        }
    }, []);

    useEffect(() => {
        const table = document.querySelector<HTMLElement>('#page-grade-report-grader-index .gradeparent');
        table?.classList.toggle('ntt-grade-compact', enabled);
        return () => table?.classList.remove('ntt-grade-compact');
    }, [enabled]);

    return <span ref={root}>{label && <button type="button" className="ntt-grade-density" aria-pressed={enabled}
        onClick={() => setEnabled(value => !value)}>{label}</button>}</span>;
}
