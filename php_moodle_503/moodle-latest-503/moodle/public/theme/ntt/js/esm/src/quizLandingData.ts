// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Quiz landing page (mod/quiz/view.php): reads what Moodle has already printed.
 *
 * Nothing is recalculated and nothing is requested from the server. The sources are Moodle's own markup:
 *  - the `.quizinfo` paragraphs ("Time limit: 30 mins", "Grading method: Highest grade", ...);
 *  - the first heading of `#feedback` ("Highest grade: 1.54 / 10.00.");
 *  - the teacher's "Attempts: 44" link;
 *  - the list of attempt cards, one summary table per attempt.
 *
 * Moodle prints every label in the user's language and the set of rows depends on the quiz settings, so nothing here
 * relies on a word. Rows are identified by their position and by their content: a "Label: value" line is split at its
 * first colon; the grade is the bold figure of the last row that has one; the attempt state is recognised by comparing
 * the cell with the four state names Moodle itself printed (the theme passes them in from the quiz language pack).
 *
 * @module theme_ntt/quizLandingData
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {parseNumber} from './quizReportData';

export type AttemptState = 'inprogress' | 'overdue' | 'finished' | 'abandoned';
export type StateNames = Record<AttemptState, string>;

/** A paragraph of the quiz information box: a "Label: value" pair, or a plain sentence when `label` is empty. */
export interface Fact {
    label: string;
    value: string;
}

/** The headline grade ("Highest grade: 1.54 / 10.00."), with the numbers exactly as Moodle printed them. */
export interface Grade {
    valueText: string;
    maxText: string;
    /** 0..100 */
    percent: number;
    /** What the figure is ("Highest grade"); empty when the heading has no words before the numbers. */
    label: string;
    /** The whole heading, for assistive technology. */
    caption: string;
}

/** The teacher's link to the results report. */
export interface Counter {
    label: string;
    /** The leading figure, e.g. "44". */
    value: string;
    /** What follows the figure, e.g. "(12 from your groups)". */
    detail: string;
    href: string;
}

/** A piece of text in a table cell. Moodle puts the grade figures in <b>. */
export interface Part {
    text: string;
    bold: boolean;
}

export interface Cell {
    label: string;
    parts: Part[];
    text: string;
}

export interface Attempt {
    key: string;
    name: string;
    /** The number at the end of the name ("Attempt 4" gives 4); the position in the list when there is none. */
    number: number;
    state: AttemptState | null;
    cells: Cell[];
    /** Index in `cells` of the cell that holds the state name, or -1. */
    stateCell: number;
    /** Index in `cells` of the grade cell, or -1. */
    gradeCell: number;
    /** The grade as printed ("1.54"), and as a share of the maximum (0..100); null when not shown yet. */
    gradeText: string | null;
    percent: number | null;
    review: {href: string; text: string; title: string} | null;
    /** Text printed instead of a review link ("Review is not allowed yet"). */
    note: string;
}

export interface Landing {
    facts: Fact[];
    grade: Grade | null;
    counter: Counter | null;
    attempts: Attempt[];
    /** The heading Moodle printed above the attempts ("Your attempts"); empty when there is none. */
    attemptsTitle: string;
    /** There is a start / continue button on the page (a student who may attempt). */
    canStart: boolean;
    /** Moodle's own list of attempt cards (what the attempts table replaces), or null. */
    attemptsList: Element | null;
    /** The pieces of Moodle's page that the figures above replace; the island hides them while it is mounted. */
    replaced: Element[];
}

const NUMBER = /\d+(?:[.,]\d+)*/g;

export const clean = (text: string | null | undefined): string => (text ?? '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();

/** "Time limit: 30 mins" gives a pair; "Closes 10:30 on Monday" and sentences without a colon stay whole. */
export function splitFact(line: string): Fact {
    const match = line.match(/^(.{1,60}?)\s*[:\uff1a]\s+(\S.*)$/);
    if (match && !/\d$/.test(match[1])) {
        return {label: match[1], value: match[2]};
    }
    return {label: '', value: line};
}

/** A date with a time of day, in any language ("Monday, 14 December 2026, 2:44 AM"). */
export function looksLikeDate(text: string): boolean {
    return /\b\d{4}\b/.test(text) && /\d{1,2}[:.]\d{2}/.test(text);
}

function readFacts(main: Element): {facts: Fact[]; node: Element | null} {
    const box = main.querySelector(':scope > .quizinfo');
    if (!box) {
        return {facts: [], node: null};
    }
    let lines = Array.from(box.querySelectorAll('p')).map(item => clean(item.textContent)).filter(Boolean);
    if (lines.length === 0 && clean(box.textContent) !== '') {
        lines = [clean(box.textContent)];
    }
    return {facts: lines.map(splitFact), node: lines.length > 0 ? box : null};
}

function readGrade(main: Element): {grade: Grade | null; node: Element | null} {
    const heading = main.querySelector('#feedback > h3:first-child');
    if (!heading) {
        return {grade: null, node: null};
    }
    const text = clean(heading.textContent);
    const tokens = text.match(NUMBER) ?? [];
    if (tokens.length !== 2) {
        return {grade: null, node: null};
    }
    const value = parseNumber(tokens[0]);
    const max = parseNumber(tokens[1]);
    if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0 || value < 0) {
        return {grade: null, node: null};
    }
    const label = clean(text.slice(0, text.indexOf(tokens[0]))).replace(/[\s:\uff1a]+$/, '');
    // The heading is usually the only thing in its box; hide the box, not just the heading, so no empty padded box is left.
    const box = heading.parentElement;
    return {
        grade: {
            valueText: tokens[0],
            maxText: tokens[1],
            percent: Math.min(100, (value / max) * 100),
            label,
            caption: text,
        },
        node: box && box.id === 'feedback' && box.children.length === 1 ? box : heading,
    };
}

function readCounter(main: Element): {counter: Counter | null; node: Element | null} {
    const link = main.querySelector<HTMLAnchorElement>('.quizattemptcounts a[href]');
    const node = link?.closest('.quizattemptcounts') ?? null;
    if (!link || !node || node.querySelector('p')) {
        return {counter: null, node: null};
    }
    const fact = splitFact(clean(link.textContent));
    const match = fact.value.match(/^(\d+(?:[.,]\d+)*)\s*(.*)$/);
    if (!fact.label || !match) {
        return {counter: null, node: null};
    }
    return {counter: {label: fact.label, value: match[1], detail: match[2], href: link.href}, node};
}

function partsOf(cell: Element): Part[] {
    const parts: Part[] = [];
    cell.childNodes.forEach(node => {
        const text = node.textContent ?? '';
        if (clean(text) === '' && !/\s/.test(text)) {
            return;
        }
        const bold = node instanceof Element && /^(b|strong)$/i.test(node.tagName);
        const last = parts[parts.length - 1];
        if (last && last.bold === bold) {
            last.text += text;
        } else {
            parts.push({text, bold});
        }
    });
    return parts
        .map(part => ({...part, text: part.text.replace(/[\s\u00a0\u202f]+/g, ' ')}))
        .filter(part => part.text !== '' && part.text !== ' ');
}

function readAttempt(card: Element, index: number, stateByName: Map<string, AttemptState>): Attempt {
    const name = clean(card.querySelector('.card-title')?.textContent);
    const rows = Array.from(card.querySelectorAll('table tr'));
    const cells: Cell[] = [];
    // The <td> of every entry of `cells`, in the same order.
    const tds: Element[] = [];
    let stateCell = -1;
    let gradeCell = -1;
    let state: AttemptState | null = null;
    let percent: number | null = null;
    let gradeText: string | null = null;

    rows.forEach(row => {
        const td = row.querySelector('td');
        if (!td) {
            return;
        }
        const text = clean(td.textContent);
        tds.push(td);
        cells.push({label: clean(row.querySelector('th')?.textContent), parts: partsOf(td), text});
        const known = stateByName.get(text.toLowerCase());
        if (known && state === null) {
            state = known;
            stateCell = cells.length - 1;
        }
        if (td.querySelector('b, strong')) {
            gradeCell = cells.length - 1;
        }
    });

    if (gradeCell >= 0) {
        const td = tds[gradeCell];
        const bold = Array.from(td.querySelectorAll('b, strong')).map(item => clean(item.textContent));
        const numbers = clean(td.textContent).match(NUMBER) ?? [];
        const value = parseNumber(bold[0]);
        gradeText = bold[0] ?? null;
        if (bold.length > 1 && Number.isFinite(parseNumber(bold[1]))) {
            // "1.54 out of 10.00 (15.38%)": Moodle prints the percentage itself.
            percent = parseNumber(bold[1]);
        } else if (numbers.length >= 2 && Number.isFinite(value) && parseNumber(numbers[1]) > 0) {
            // "80 out of 100": the grade is already a percentage of a maximum of 100, or the maximum is printed.
            percent = (value / parseNumber(numbers[1])) * 100;
        }
        if (percent !== null) {
            percent = Math.max(0, Math.min(100, percent));
        }
    }

    const link = card.querySelector<HTMLAnchorElement>('.card-body a[href]');
    const number = Number.parseInt((name.match(/(\d+)\s*$/) ?? [])[1] ?? '', 10);
    return {
        key: link?.href ?? `${name}-${index}`,
        name,
        number: Number.isFinite(number) ? number : index + 1,
        state,
        cells,
        stateCell,
        gradeCell,
        gradeText,
        percent,
        review: link ? {href: link.href, text: clean(link.textContent), title: link.getAttribute('title') ?? ''} : null,
        note: link ? '' : clean(card.querySelector('.card-body')?.textContent),
    };
}

function readAttempts(main: Element, states: StateNames): {
    attempts: Attempt[];
    title: string;
    list: Element | null;
    nodes: Element[];
} {
    const list = Array.from(main.querySelectorAll(':scope > ul')).find(item => item.querySelector('table.quizreviewsummary'));
    if (!list) {
        return {attempts: [], title: '', list: null, nodes: []};
    }
    const stateByName = new Map<string, AttemptState>();
    (Object.keys(states) as AttemptState[]).forEach(key => {
        const name = clean(states[key]).toLowerCase();
        if (name !== '') {
            stateByName.set(name, key);
        }
    });
    const attempts = Array.from(list.querySelectorAll(':scope > li .card')).map(
        (card, index) => readAttempt(card, index, stateByName),
    );
    const heading = list.previousElementSibling?.matches('h3') ? list.previousElementSibling : null;
    return {
        attempts,
        title: clean(heading?.textContent),
        list: attempts.length > 0 ? list : null,
        nodes: attempts.length > 0 ? [list, ...(heading ? [heading] : [])] : [],
    };
}

/**
 * Reads the landing page. Returns null when the page has nothing to show (no information, no grade, no attempts), so the
 * caller leaves Moodle's own page alone.
 */
export function readLanding(root: ParentNode, states: StateNames): Landing | null {
    const main = root.querySelector('[role="main"]');
    if (!main) {
        return null;
    }
    const info = readFacts(main);
    const grade = readGrade(main);
    const counter = readCounter(main);
    const list = readAttempts(main, states);

    const landing: Landing = {
        facts: info.facts,
        grade: grade.grade,
        counter: counter.counter,
        attempts: list.attempts,
        attemptsTitle: list.title,
        canStart: main.querySelector('.quizstartbuttondiv') !== null,
        attemptsList: list.list,
        replaced: [info.node, grade.node, counter.node, ...list.nodes].filter((node): node is Element => node !== null),
    };
    const empty = landing.facts.length === 0 && !landing.grade && !landing.counter && landing.attempts.length === 0;
    return empty ? null : landing;
}
