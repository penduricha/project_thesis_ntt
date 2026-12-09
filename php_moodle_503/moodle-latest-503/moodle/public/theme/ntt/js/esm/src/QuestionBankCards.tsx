// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Card view for the question bank list (presentation only).
 *
 * Moodle renders a 14-column <table> and its column-resize script writes inline widths (~1850px) that overflow the
 * content area. The theme turns each <tr> into a card with CSS (scss/ntt/_question.scss); this island adds the parts
 * CSS cannot do:
 *  - a Cards | Table switch and an expand/collapse-all button (view is remembered in localStorage when available),
 *  - a "Details" toggle next to each question name, and click-on-card to open or close the details,
 *  - data-ntt-label on each <td> (copied from its column title) so the compact chips are labelled.
 *
 * Moodle keeps ownership of the table, checkboxes, bulk actions, status select, Edit menu, sorting, paging and filtering.
 * React only owns its toolbar and one slot element per row (portal); everything it adds is removed on unmount. When Moodle
 * replaces the table the rows are matched again by question id; if Moodle re-renders the whole controls area the island
 * restarts with every card collapsed.
 * Without this script the cards still render with every detail visible.
 *
 * @module theme_ntt/QuestionBankCards
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

type View = 'cards' | 'table';
type Row = {id: string; tr: HTMLTableRowElement; slot: HTMLElement; name: string};

const PAGE = 'page-question-edit';
const STORAGE_KEY = 'ntt.qbank.view';
// Elements that keep their own click behaviour: a click on them must not toggle the card.
const INTERACTIVE = 'a, button, input, select, textarea, label, summary, [role="button"], [contenteditable], .dropdown-menu';

const readView = (): View => {
    try {
        return window.localStorage.getItem(STORAGE_KEY) === 'table' ? 'table' : 'cards';
    } catch {
        return 'cards';
    }
};

const windowEl = () => document.querySelector<HTMLElement>('#page-question-edit .questionbankwindow');
const tableEl = () => windowEl()?.querySelector<HTMLTableElement>('table.question-bank-table') ?? null;

// Column title from a <th>: the visible title when there is one, otherwise the name inside the quotes of the
// "Move column 'X'" handle title, otherwise the cell text without menus and sorters.
const columnLabel = (th: HTMLElement): string => {
    const clean = (value: string | null | undefined) => (value || '').replace(/\s+/g, ' ').trim();
    const title = clean(th.querySelector('.header-text .title, .header-text > span, .header-text > label')?.textContent);
    if (title) return title;
    const quoted = /['"‘“«„](.+?)['"’”»“]/.exec(th.querySelector('.qbank_columnsortorder-action-handle.move')?.getAttribute('title') || '');
    if (quoted) return clean(quoted[1]);
    const copy = th.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('.handle-container, .action-menu, .sorters, .help-icon').forEach(el => el.remove());
    return clean(copy.textContent);
};

const rowId = (tr: HTMLTableRowElement, index: number): string =>
    tr.querySelector<HTMLInputElement>('input[type="checkbox"][name^="q"]')?.name || `row-${index}`;

export default function QuestionBankCards() {
    const root = useRef<HTMLSpanElement>(null);
    const [text, setText] = useState<Record<string, string>>({});
    const [view, setView] = useState<View>(readView);
    const [rows, setRows] = useState<Row[]>([]);
    const [open, setOpen] = useState<Set<string>>(() => new Set());
    const viewRef = useRef(view);
    const textRef = useRef(text);
    const rowsRef = useRef<Row[]>([]);
    viewRef.current = view;
    textRef.current = text;

    useEffect(() => {
        const host = root.current?.closest<HTMLElement>('.ntt-qbank-host');
        const d = host?.dataset || {};
        setText({
            view: d.viewLabel || '', cards: d.cardsLabel || '', table: d.tableLabel || '', details: d.detailsLabel || '',
            expand: d.expandLabel || '', collapse: d.collapseLabel || '', count: d.countLabel || '', sort: d.sortLabel || '',
        });
    }, []);

    // Keep the DOM in step with Moodle: label cells, add one slot per row, mark the window as "enhanced".
    const sync = useCallback(() => {
        const win = windowEl();
        const table = tableEl();
        if (!win || !table) {
            rowsRef.current = [];
            setRows(previous => (previous.length ? [] : previous));
            return;
        }
        win.classList.add('ntt-qjs');
        win.classList.toggle('ntt-qtable', viewRef.current === 'table');

        const head = table.tHead?.rows[0];
        const labels = head ? Array.from(head.cells).map(columnLabel) : [];
        if (head && textRef.current.sort) head.dataset.nttSortlabel = textRef.current.sort;
        // Sort bar: prefix a sorter group with its column title unless the sorters already say it ("Question name / ID number").
        if (head) {
            Array.from(head.cells).forEach((th, i) => {
                const sorters = th.querySelector('.sorters')?.textContent || '';
                const prefix = labels[i] && sorters && !sorters.includes(labels[i]) ? labels[i] : '';
                if (prefix) th.dataset.nttPrefix = prefix; else th.removeAttribute('data-ntt-prefix');
            });
        }

        const next: Row[] = [];
        Array.from(table.tBodies[0]?.rows || []).forEach((tr, index) => {
            const cells = Array.from(tr.cells);
            if (labels.length && cells.length === labels.length) {
                cells.forEach((td, i) => {
                    if (labels[i] && td.dataset.nttLabel !== labels[i]) td.dataset.nttLabel = labels[i];
                });
            }
            const nameCell = tr.querySelector<HTMLElement>('td.qnameidnumbertags');
            if (!nameCell) return;
            let slot = nameCell.querySelector<HTMLElement>(':scope > .ntt-qrow-slot');
            if (!slot) {
                slot = document.createElement('span');
                slot.className = 'ntt-qrow-slot';
                nameCell.append(slot);
            }
            const name = nameCell.querySelector('a')?.textContent?.trim() || '';
            next.push({id: rowId(tr, index), tr, slot, name});
        });

        const previous = rowsRef.current;
        const same = previous.length === next.length && previous.every((r, i) => r.tr === next[i].tr && r.slot === next[i].slot);
        if (!same) {
            rowsRef.current = next;
            setRows(next);
        }
    }, []);

    useEffect(() => {
        if (document.body.id !== PAGE) return;
        const scope = document.querySelector<HTMLElement>('#region-main') || document.body;
        let frame = 0;
        const observer = new MutationObserver(() => {
            if (frame) return;
            frame = window.requestAnimationFrame(() => {
                frame = 0;
                // Ignore our own writes while syncing, then listen again.
                observer.disconnect();
                sync();
                observer.takeRecords();
                observer.observe(scope, {childList: true, subtree: true});
            });
        });
        sync();
        observer.takeRecords();
        observer.observe(scope, {childList: true, subtree: true});
        return () => {
            observer.disconnect();
            if (frame) window.cancelAnimationFrame(frame);
            const win = windowEl();
            win?.classList.remove('ntt-qjs', 'ntt-qtable');
            const table = tableEl();
            table?.querySelectorAll('.ntt-qrow-slot').forEach(el => el.remove());
            table?.querySelectorAll<HTMLElement>('[data-ntt-label], [data-ntt-prefix], [data-ntt-sortlabel]').forEach(el => {
                el.removeAttribute('data-ntt-label');
                el.removeAttribute('data-ntt-prefix');
                el.removeAttribute('data-ntt-sortlabel');
            });
            table?.querySelectorAll('tr.ntt-qrow-open').forEach(el => el.classList.remove('ntt-qrow-open'));
        };
    }, [sync]);

    // Labels arrive after the first sync (strings are read in an effect): run once more.
    useEffect(() => {
        if (document.body.id === PAGE) sync();
    }, [text, sync]);

    useEffect(() => {
        windowEl()?.classList.toggle('ntt-qtable', view === 'table');
        try {
            window.localStorage.setItem(STORAGE_KEY, view);
        } catch {
            // Storage can be blocked; the view then simply is not remembered.
        }
    }, [view]);

    // Open state lives in React (by question id) and is written to the rows Moodle owns.
    useEffect(() => {
        rows.forEach(row => row.tr.classList.toggle('ntt-qrow-open', open.has(row.id)));
    }, [rows, open]);

    const toggle = useCallback((id: string) => {
        setOpen(previous => {
            const next = new Set(previous);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    }, []);

    // Click on the empty part of a card opens or closes its details.
    useEffect(() => {
        const win = windowEl();
        if (!win || view !== 'cards') return;
        const onClick = (event: MouseEvent) => {
            const target = event.target as HTMLElement | null;
            const tr = target?.closest<HTMLTableRowElement>('table.question-bank-table > tbody > tr');
            if (!tr || target?.closest(INTERACTIVE)) return;
            if (window.getSelection()?.toString()) return; // the user is selecting text
            const row = rowsRef.current.find(r => r.tr === tr);
            if (row) toggle(row.id);
        };
        win.addEventListener('click', onClick);
        return () => win.removeEventListener('click', onClick);
    }, [view, toggle, rows.length]);

    const allOpen = rows.length > 0 && rows.every(row => open.has(row.id));
    const toggleAll = () => setOpen(allOpen ? new Set() : new Set(rows.map(row => row.id)));

    if (document.body.id !== PAGE) return <span ref={root} />;

    return (
        <span ref={root} className="ntt-qtools">
            {text.count && <span className="ntt-qcount" aria-live="polite">{text.count}: <strong>{rows.length}</strong></span>}
            <span className="ntt-qseg" role="group" aria-label={text.view}>
                <button type="button" aria-pressed={view === 'cards'} onClick={() => setView('cards')}>{text.cards}</button>
                <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}>{text.table}</button>
            </span>
            {view === 'cards' && rows.length > 0 && (
                <button type="button" className="ntt-qexpand" onClick={toggleAll}>{allOpen ? text.collapse : text.expand}</button>
            )}
            {view === 'cards' && rows.map(row => createPortal(
                <button type="button" className="ntt-qrow-toggle" aria-expanded={open.has(row.id)}
                    aria-label={`${text.details}: ${row.name}`} onClick={() => toggle(row.id)}>{text.details}</button>,
                row.slot,
                row.id,
            ))}
        </span>
    );
}
