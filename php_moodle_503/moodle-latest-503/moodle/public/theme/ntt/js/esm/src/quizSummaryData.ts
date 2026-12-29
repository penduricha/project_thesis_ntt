// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Summary of attempt (mod/quiz/summary.php): reads what Moodle has already printed.
 *
 * The only source is Moodle's own table `table.quizsummaryofattempt`. Nothing is recalculated and nothing is requested from
 * the server. Each question is one row whose CSS classes are Moodle's own (`quizsummary7 answersaved`: the slot and the
 * question state, from question_state::get_state_class), so the state is read from the class and never from a word, which
 * keeps it right in every language:
 *  - first cell: the question number, a link to the question when the quiz allows navigation (a sequential quiz and an
 *    overdue attempt print the number without a link), with Moodle's flag icon (`img.questionflag`) when it is flagged;
 *  - second cell: the status text; third cell (only when the quiz shows marks): the marks;
 *  - a `quizsummaryheading` row starts each section (empty when the quiz has a single unnamed section).
 *
 * @module theme_ntt/quizSummaryData
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {clean} from './quizLandingData';

/**
 * What a row means for the student.
 *  - todo, incomplete: still to do (Moodle's "Not yet answered" and "Incomplete answer", both counted as unanswered by the
 *    confirmation dialogue that Moodle itself shows before submitting);
 *  - skipped: closed without an answer ("Not answered");
 *  - saved: an answer is stored (also questions that are complete or waiting to be graded);
 *  - correct, partial, wrong: graded already (interactive quizzes that show correctness while the attempt is open).
 */
export type Kind = 'todo' | 'incomplete' | 'skipped' | 'saved' | 'correct' | 'partial' | 'wrong' | 'unknown';

/** The question states of question_state::get_state_class() that can appear in the table. */
const KINDS = new Map<string, Kind>([
    ['notyetanswered', 'todo'],
    ['invalidanswer', 'incomplete'],
    ['notanswered', 'skipped'],
    ['answersaved', 'saved'],
    ['complete', 'saved'],
    ['requiresgrading', 'saved'],
    ['correct', 'correct'],
    ['partiallycorrect', 'partial'],
    ['incorrect', 'wrong'],
]);

export interface Question {
    key: string;
    /** The slot number of the question in the quiz (the digits of `quizsummary7`). */
    slot: number;
    /** The number as Moodle prints it ("7", or a custom number such as "2a"). */
    label: string;
    /** Where the question is, or null when the quiz does not let the student go there. */
    href: string | null;
    /** Moodle's status text ("Answer saved"). */
    status: string;
    /** The marks cell, empty when the quiz does not show marks (yet). */
    marks: string;
    flagged: boolean;
    kind: Kind;
}

export interface Section {
    /** The section heading as Moodle prints it, empty for the unnamed section of a one-section quiz. */
    title: string;
    questions: Question[];
}

export interface Counts {
    total: number;
    /** Questions that have an answer stored or are already graded. */
    answered: number;
    /** Questions with no (or no complete) answer. */
    unanswered: number;
    flagged: number;
}

export interface Summary {
    questions: Question[];
    /** Only the sections that have at least one question. */
    sections: Section[];
    counts: Counts;
    /** True when the question numbers are links. */
    canNavigate: boolean;
    /** The first question that still needs an answer and can be opened. */
    next: Question | null;
    /** The header of the first column ("Question") and of the third one ("Marks", empty when there is none): they name each chip. */
    questionHeader: string;
    marksHeader: string;
    table: HTMLTableElement;
    /** The element that holds the table (Moodle's `.table-responsive`), or the table itself. */
    wrap: HTMLElement;
}

const SLOT_CLASS = /^quizsummary(\d+)$/;

export const isOpen = (kind: Kind): boolean => kind === 'todo' || kind === 'incomplete';

function readQuestion(row: HTMLTableRowElement, slot: number): Question {
    const cells = Array.from(row.cells);
    const link = cells[0]?.querySelector<HTMLAnchorElement>('a[href]') ?? null;
    const label = clean(cells[0]?.textContent) || String(slot);
    const state = Array.from(row.classList).find(name => KINDS.has(name));
    return {
        key: `q${slot}`,
        slot,
        label,
        href: link ? link.href : null,
        status: clean(cells[1]?.textContent),
        marks: clean(cells[2]?.textContent),
        flagged: row.querySelector('img.questionflag') !== null,
        kind: state ? (KINDS.get(state) as Kind) : 'unknown',
    };
}

/** Returns null when the page has no summary table or the table has no question, so the caller leaves Moodle's page alone. */
export function readSummary(root: ParentNode): Summary | null {
    const table = root.querySelector<HTMLTableElement>('table.quizsummaryofattempt');
    if (!table) {
        return null;
    }

    const sections: Section[] = [];
    const questions: Question[] = [];
    let current: Section | null = null;
    table.querySelectorAll<HTMLTableRowElement>('tbody > tr').forEach(row => {
        if (row.classList.contains('quizsummaryheading')) {
            current = {title: clean(row.textContent), questions: []};
            sections.push(current);
            return;
        }
        const match = Array.from(row.classList).map(name => SLOT_CLASS.exec(name)).find(found => found !== null);
        if (!match) {
            return;
        }
        if (!current) {
            current = {title: '', questions: []};
            sections.push(current);
        }
        const question = readQuestion(row, Number(match[1]));
        current.questions.push(question);
        questions.push(question);
    });
    if (questions.length === 0) {
        return null;
    }

    const headers = Array.from(table.querySelectorAll('thead th'));
    const unanswered = questions.filter(question => question.kind === 'todo' || question.kind === 'incomplete'
        || question.kind === 'skipped').length;
    const answered = questions.filter(question => question.kind === 'saved' || question.kind === 'correct'
        || question.kind === 'partial' || question.kind === 'wrong').length;

    return {
        questions,
        sections: sections.filter(section => section.questions.length > 0),
        counts: {
            total: questions.length,
            answered,
            unanswered,
            flagged: questions.filter(question => question.flagged).length,
        },
        canNavigate: questions.some(question => question.href !== null),
        next: questions.find(question => isOpen(question.kind) && question.href !== null) ?? null,
        questionHeader: clean(headers[0]?.textContent),
        marksHeader: clean(headers[2]?.textContent),
        table,
        wrap: table.closest<HTMLElement>('.table-responsive') ?? table,
    };
}
