// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Quiz report: presentation hooks on Moodle's own grades table.
 *
 * The table is not rebuilt, moved or re-rendered: sorting, paging, selection, links and bulk actions stay Moodle's.
 * This only tags the existing cells with data attributes so the theme's CSS can style columns by what they hold
 * (a status chip, a grade bar, narrow question columns, the average row) without depending on the column order, and
 * removes every tag again when the dashboard unmounts. The one change to the content is cosmetic: a date and its time
 * become two lines, and the original text comes back on unmount.
 *
 * @module theme_ntt/quizReportTable
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {parseNumber, type ReportData} from './quizReportData';

const COLUMNS: Record<string, string> = {
    picture: 'picture',
    firstname: 'name',
    lastname: 'name',
    fullname: 'name',
    email: 'email',
    state: 'state',
    timestart: 'date',
    timefinish: 'date',
    duration: 'duration',
    sumgrades: 'grade',
    feedbacktext: 'feedback',
};

function columnKind(header: HTMLTableCellElement): string {
    if (header.querySelector('input[type="checkbox"]')) {
        return 'select';
    }
    const key = header.querySelector<HTMLElement>('[data-sortby]')?.dataset.sortby ?? '';
    if (/^qsgrade\d+$/.test(key)) {
        return 'question';
    }
    if (COLUMNS[key]) {
        return COLUMNS[key];
    }
    if (header.classList.contains('picture')) {
        return 'picture';
    }
    return header.classList.contains('sticky-column') ? 'name' : '';
}

/** Moodle prints each attempt state with the same words as the state filter of the form: map words to state names. */
function stateNames(form: HTMLFormElement | null): Map<string, string> {
    const names = new Map<string, string>();
    form?.querySelectorAll<HTMLInputElement>('input[type="checkbox"][name^="state"]').forEach(input => {
        const label = (input.closest('label')?.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (label) {
            names.set(label, input.name.replace(/^state/, ''));
        }
    });
    return names;
}

const TIME = /\d{1,2}:\d{2}/;

/**
 * Moodle prints a date and its time as one text ("13 December 2026 9:08 AM"), which wraps wherever the column ends.
 * Puts the date on one line and the time on the next. Returns the function that puts the original text back, or
 * null when the text has another shape (an empty "-", a time that comes first) and is left alone.
 */
function splitDateTime(cell: HTMLTableCellElement): (() => void) | null {
    const original = cell.firstChild;
    if (cell.childNodes.length !== 1 || original?.nodeType !== Node.TEXT_NODE) {
        return null;
    }
    const text = (original.nodeValue ?? '').replace(/\s+/g, ' ').trim();
    const at = text.search(TIME);
    if (at <= 0) {
        return null;
    }
    const day = document.createElement('span');
    day.className = 'ntt-qr-day';
    day.textContent = text.slice(0, at).replace(/[\s,]+$/, '');
    const time = document.createElement('span');
    time.className = 'ntt-qr-time';
    time.textContent = text.slice(at);
    cell.replaceChildren(day, time);
    return () => cell.replaceChildren(original);
}

/**
 * Tags the table. Returns the function that removes every tag.
 */
export function enhanceTable(table: HTMLTableElement, data: ReportData, form: HTMLFormElement | null): () => void {
    const tagged: HTMLElement[] = [];
    const undo: Array<() => void> = [];
    const tag = (element: HTMLElement, name: string, value: string) => {
        element.dataset[name] = value;
        tagged.push(element);
    };

    table.classList.add('ntt-qr-table');

    const headers = Array.from(table.querySelectorAll<HTMLTableCellElement>('thead tr:first-child > th'));
    const kinds = headers.map(columnKind);
    headers.forEach((header, index) => kinds[index] && tag(header, 'nttCol', kinds[index]));

    const states = stateNames(form);
    const gradeIndex = kinds.indexOf('grade');
    const max = data.maxGrade ?? 0;

    for (const row of Array.from(table.querySelectorAll<HTMLTableRowElement>('tbody > tr'))) {
        const isAverage = Boolean(row.querySelector('.avgcell'));
        tag(row, 'nttRow', isAverage ? 'average' : 'attempt');
        Array.from(row.cells).forEach((cell, index) => {
            if (kinds[index]) {
                tag(cell, 'nttCol', kinds[index]);
            }
        });
        if (isAverage) {
            continue;
        }
        Array.from(row.cells).forEach((cell, index) => {
            const restore = kinds[index] === 'date' ? splitDateTime(cell) : null;
            if (restore) {
                undo.push(restore);
            }
        });
        const stateCell = row.cells[kinds.indexOf('state')];
        if (stateCell) {
            const name = states.get((stateCell.textContent ?? '').replace(/\s+/g, ' ').trim());
            if (name) {
                tag(stateCell, 'nttState', name);
            }
        }
        const gradeCell = gradeIndex >= 0 ? row.cells[gradeIndex] : undefined;
        if (gradeCell && max > 0) {
            const value = parseNumber(gradeCell.textContent);
            if (Number.isFinite(value)) {
                gradeCell.style.setProperty('--ntt-pct', String(Math.max(0, Math.min(100, (value / max) * 100))));
                tagged.push(gradeCell);
            }
        }
    }

    return () => {
        undo.forEach(restore => restore());
        table.classList.remove('ntt-qr-table');
        for (const element of tagged) {
            delete element.dataset.nttCol;
            delete element.dataset.nttRow;
            delete element.dataset.nttState;
            element.style.removeProperty('--ntt-pct');
        }
    };
}
