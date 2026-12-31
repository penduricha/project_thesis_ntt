// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Presentation-only tools for the Moodle grader report: the visible-student count and the row-density toggle.
 * The server-rendered table, grading forms, sticky headers, search and filters stay Moodle-owned.
 *
 * The controls are rendered into the report toolbar (next to the report switcher, search and name filter) instead of
 * at the bottom of the page where Moodle's per-page selector sits. React only owns the one slot element it creates and
 * removes again on unmount; it never moves, clones or re-renders any Moodle node. Without the toolbar it falls back
 * to rendering in place, exactly as before.
 *
 * It also tells the stylesheet where the table frame starts (--ntt-gr-top on `.gradeparent`): on wide screens the frame
 * is as tall as the rest of the viewport, and that depends on how tall the page header and toolbar currently are.
 *
 * @module theme_ntt/GraderDensity
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

const TOOLBAR = '#region-main .tertiary-navigation > .d-flex';

export default function GraderDensity() {
    const root = useRef<HTMLSpanElement>(null);
    const [label, setLabel] = useState('');
    const [enabled, setEnabled] = useState(false);
    const [countLabel, setCountLabel] = useState('');
    const [count, setCount] = useState(0);
    const [slot, setSlot] = useState<HTMLElement | null>(null);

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

    // Distance from the top of the page to the table frame, for the frame's max-height in _grader.scss. It changes when the
    // toolbar wraps (narrow main column, drawers open) or a notice appears above the table, so follow layout changes.
    useEffect(() => {
        const frame = document.querySelector<HTMLElement>('#page-grade-report-grader-index .gradeparent');
        if (!frame) return;
        const measure = () => {
            const top = Math.round(frame.getBoundingClientRect().top + window.scrollY);
            frame.style.setProperty('--ntt-gr-top', `${top}px`);
        };
        let raf = 0;
        const schedule = () => {
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(measure);
        };
        measure();
        const observer = new ResizeObserver(schedule);
        observer.observe(document.body);
        window.addEventListener('resize', schedule);
        return () => {
            cancelAnimationFrame(raf);
            observer.disconnect();
            window.removeEventListener('resize', schedule);
            frame.style.removeProperty('--ntt-gr-top');
        };
    }, []);

    // A slot at the end of the Moodle toolbar; ms-auto pushes it to the right edge.
    useEffect(() => {
        const bar = document.querySelector<HTMLElement>(TOOLBAR);
        if (document.body.id !== 'page-grade-report-grader-index' || !bar) return;
        const el = document.createElement('div');
        el.className = 'navitem ntt-grade-tools-slot';
        bar.append(el);
        setSlot(el);
        return () => {
            el.remove();
            setSlot(null);
        };
    }, []);

    const tools = (
        <span className="ntt-grade-tools">
            {countLabel && <span className="ntt-grade-count" aria-live="polite">{countLabel}: <strong>{count}</strong></span>}
            {label && <button type="button" className="ntt-grade-density" aria-pressed={enabled}
                onClick={() => setEnabled(value => !value)}>{label}</button>}
        </span>
    );

    return <span ref={root}>{slot ? createPortal(tools, slot) : tools}</span>;
}
