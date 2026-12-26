// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Quiz "Results > Grades" report: reads the figures Moodle has already worked out and printed on the page.
 *
 * Nothing is recalculated and nothing is requested from the server. The sources are Moodle's own markup:
 *  - "Attempts: N" above the form;
 *  - the "Overall average" row of the grades table (average grade, number of graded attempts, average mark per question);
 *  - the headers of that table (maximum grade, maximum mark per question), found through their sort keys;
 *  - the accessible data table behind Moodle's "Overall number of students achieving grade ranges" chart.
 * So every number shown by the dashboard is the number of the whole report, not of the table page that is on screen.
 *
 * @module theme_ntt/quizReportData
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export interface Band {
    lo: number;
    hi: number;
    label: string;
    count: number;
}

export interface Question {
    /** 1-based position among the columns, used for the chart axis. */
    n: number;
    /** The label of the column header, e.g. "Q. 3". */
    label: string;
    avg: number;
    max: number;
    /** avg / max, 0..1 */
    pct: number;
    count: number;
}

export interface ReportData {
    attempts: number | null;
    graded: number | null;
    avgGrade: number | null;
    avgDecimals: number;
    maxGrade: number | null;
    bands: Band[];
    students: number;
    questions: Question[];
    gradingMethod: string;
    title: string;
}

/** Share of the maximum grade where each tier starts, best tier first. The last tier starts at 0. */
export const TIER_MIN = [0.8, 0.65, 0.5, 0];
/** Share of the maximum mark where each difficulty class starts, easiest first. The last class starts at 0. */
export const LEVEL_MIN = [0.8, 0.4, 0];

/**
 * Parses a number printed by Moodle in any locale ("1.54", "1,54", "1,234.5", "(42)").
 */
export function parseNumber(text: string | null | undefined): number {
    const match = (text ?? '').replace(/[\s\u00a0\u202f]/g, '').match(/-?\d[\d.,]*/);
    if (!match) {
        return NaN;
    }
    let value = match[0];
    const dot = value.lastIndexOf('.');
    const comma = value.lastIndexOf(',');
    if (dot >= 0 && comma >= 0) {
        // Both marks present: the one that comes last is the decimal mark.
        const decimal = Math.max(dot, comma);
        value = value.slice(0, decimal).replace(/[.,]/g, '') + '.' + value.slice(decimal + 1);
    } else if (comma >= 0) {
        // A lone comma followed by exactly three digits is a thousands mark ("1,234"), otherwise a decimal mark ("1,5").
        value = /^-?\d{1,3}(,\d{3})+$/.test(value) ? value.replace(/,/g, '') : value.replace(',', '.');
    }
    return Number.parseFloat(value);
}

/** Number of decimals that Moodle printed in a figure ("0.04" gives 2). */
export function decimalsOf(text: string | null | undefined): number {
    const match = (text ?? '').match(/\d[.,](\d+)\s*$/) ?? (text ?? '').match(/\d[.,](\d+)/);
    return match ? Math.min(match[1].length, 5) : 0;
}

function integerOf(text: string | null | undefined): number | null {
    const digits = (text ?? '').replace(/[^\d]/g, '');
    return digits ? Number.parseInt(digits, 10) : null;
}

function parseRange(label: string): {lo: number; hi: number} | null {
    const match = label.match(/(-?\d[\d.,]*)\s*[-\u2013\u2014]\s*(-?\d[\d.,]*)/);
    if (!match) {
        return null;
    }
    const lo = parseNumber(match[1]);
    const hi = parseNumber(match[2]);
    return Number.isFinite(lo) && Number.isFinite(hi) && hi > lo ? {lo, hi} : null;
}

function sortKey(cell: HTMLTableCellElement): string {
    return cell.querySelector<HTMLElement>('[data-sortby]')?.dataset.sortby ?? '';
}

/** The text after the slash of a header such as "Grade/10.00" or "Q. 3 /0.77". */
function afterSlash(cell: HTMLTableCellElement): {before: string; max: number} {
    const text = (cell.textContent ?? '').replace(/\s+/g, ' ').trim();
    const cut = text.lastIndexOf('/');
    return cut < 0
        ? {before: text, max: NaN}
        : {before: text.slice(0, cut).trim(), max: parseNumber(text.slice(cut + 1))};
}

function readBands(root: ParentNode): Band[] {
    const bands: Band[] = [];
    const table = root.querySelector('table.chart-output-htmltable');
    if (!table) {
        return bands;
    }
    for (const row of Array.from(table.querySelectorAll('tr'))) {
        const head = row.querySelector('th[scope="row"]');
        const value = row.querySelector('td');
        if (!head || !value) {
            continue;
        }
        const label = (head.textContent ?? '').trim();
        const range = parseRange(label);
        const count = parseNumber(value.textContent);
        if (!range || !Number.isFinite(count)) {
            // One unreadable row makes the whole distribution unreliable: better no chart than a wrong one.
            return [];
        }
        bands.push({...range, label, count});
    }
    return bands.sort((a, b) => a.lo - b.lo);
}

export function readReport(root: ParentNode = document): ReportData | null {
    const table = root.querySelector<HTMLTableElement>('table#attempts');
    if (!table) {
        return null;
    }

    const counter = Array.from(root.querySelectorAll('.quizattemptcounts')).find(el => !el.querySelector('p'));
    const attempts = integerOf(counter?.textContent);

    const headers = Array.from(table.querySelectorAll<HTMLTableCellElement>('thead tr:first-child > th'));
    const rows = Array.from(table.querySelectorAll<HTMLTableRowElement>('tbody > tr'));
    // Group rows come first and the overall row last, so the last row that holds averages is the overall one.
    const averageRows = rows.filter(row => row.querySelector('.avgcell'));
    const overall = averageRows[averageRows.length - 1] ?? null;

    let gradeColumn = headers.findIndex(th => sortKey(th) === 'sumgrades');
    const questionColumns = headers
        .map((th, index) => ({th, index}))
        .filter(({th}) => /^qsgrade\d+$/.test(sortKey(th)));
    if (gradeColumn < 0 && overall) {
        // Columns that are not sortable carry no key: the first average cell is the grade.
        gradeColumn = Array.from(overall.cells).findIndex(cell => cell.querySelector('.avgcell'));
    }

    let avgGrade: number | null = null;
    let graded: number | null = null;
    let maxGrade: number | null = null;
    let avgDecimals = 2;
    if (gradeColumn >= 0) {
        const {max} = afterSlash(headers[gradeColumn]);
        maxGrade = Number.isFinite(max) && max > 0 ? max : null;
        const cell = overall?.cells[gradeColumn];
        const average = cell?.querySelector('.average')?.textContent ?? '';
        const value = parseNumber(average);
        avgGrade = Number.isFinite(value) ? value : null;
        avgDecimals = decimalsOf(average) || 2;
        graded = integerOf(cell?.querySelector('.count')?.textContent);
    }

    const questions: Question[] = [];
    questionColumns.forEach(({th, index}, position) => {
        const {before, max} = afterSlash(th);
        const cell = overall?.cells[index];
        const avg = parseNumber(cell?.querySelector('.average')?.textContent);
        if (!(max > 0) || !Number.isFinite(avg)) {
            return;
        }
        questions.push({
            n: position + 1,
            label: before || `Q. ${position + 1}`,
            avg,
            max,
            pct: Math.max(0, Math.min(1, avg / max)),
            count: integerOf(cell?.querySelector('.count')?.textContent) ?? 0,
        });
    });

    const bands = readBands(root);
    const students = bands.reduce((sum, band) => sum + band.count, 0);
    if (maxGrade === null && bands.length) {
        maxGrade = bands[bands.length - 1].hi;
    }

    const heading = root.querySelector('.page-header-headings h1, #page-header h1');
    return {
        attempts,
        graded,
        avgGrade,
        avgDecimals,
        maxGrade,
        bands,
        students,
        questions,
        gradingMethod: (root.querySelector('.quizattemptcounts .gradedattempt')?.textContent ?? '').trim(),
        title: ((heading?.textContent ?? '') || document.title.split('|')[0]).trim(),
    };
}

/** Index of the class a value falls in, for thresholds given best-first ([0.8, 0.65, 0.5, 0]). */
/**
 * Moodle draws about 20 grade bands whatever the number of students, so with few students most bands are empty. Returns
 * how many neighbouring bands to merge into one bar: 4 below 20 students, 2 below 100, none above. Only a size that
 * divides the number of bands is used, so no bar is left narrower than the others.
 */
export function bandGroupSize(bandCount: number, students: number): number {
    const wanted = students < 20 ? 4 : students < 100 ? 2 : 1;
    return [4, 2, 1].find(size => size <= wanted && bandCount % size === 0) ?? 1;
}

/** Merges every `size` neighbouring bands into one; the counts add up, the range spans all of them. */
export function mergeBands(bands: Band[], size: number): Band[] {
    if (size <= 1) {
        return bands;
    }
    const merged: Band[] = [];
    for (let start = 0; start < bands.length; start += size) {
        const part = bands.slice(start, start + size);
        const lo = part[0].lo;
        const hi = part[part.length - 1].hi;
        merged.push({lo, hi, label: `${lo} - ${hi}`, count: part.reduce((sum, band) => sum + band.count, 0)});
    }
    return merged;
}

export function classOf(share: number, thresholds: number[]): number {
    const index = thresholds.findIndex(min => share >= min - 1e-9);
    return index < 0 ? thresholds.length - 1 : index;
}

/**
 * Splits the students of the grade distribution into the four tiers. A band is placed by its middle, so a band that
 * straddles a limit (only possible when Moodle's band width does not divide the limits) is reported as approximate.
 */
export function tiersFromBands(bands: Band[], maxGrade: number): {counts: number[]; approximate: boolean} {
    const counts = TIER_MIN.map(() => 0);
    let approximate = false;
    for (const band of bands) {
        counts[classOf((band.lo + band.hi) / 2 / maxGrade, TIER_MIN)] += band.count;
        for (const limit of TIER_MIN.slice(0, -1)) {
            if (band.count > 0 && band.lo / maxGrade < limit - 1e-6 && band.hi / maxGrade > limit + 1e-6) {
                approximate = true;
            }
        }
    }
    return {counts, approximate};
}

/** Index of the lowest and of the highest question; among questions with the same average, the earliest one. */
export function extremes(questions: Question[]): {hardest: number; easiest: number} {
    let hardest = 0;
    let easiest = 0;
    questions.forEach((question, index) => {
        if (question.pct < questions[hardest].pct) {
            hardest = index;
        }
        if (question.pct > questions[easiest].pct) {
            easiest = index;
        }
    });
    return {hardest, easiest};
}

export function levelsFromQuestions(questions: Question[]): number[] {
    const counts = LEVEL_MIN.map(() => 0);
    for (const question of questions) {
        counts[classOf(question.pct, LEVEL_MIN)] += 1;
    }
    return counts;
}

/** Whole-number percentages of `values` that add up to exactly 100 (largest remainder method). */
export function shares(values: number[]): number[] {
    const total = values.reduce((sum, value) => sum + value, 0);
    if (total <= 0) {
        return values.map(() => 0);
    }
    const exact = values.map(value => (value / total) * 100);
    const floors = exact.map(Math.floor);
    let left = 100 - floors.reduce((sum, value) => sum + value, 0);
    exact
        .map((value, index) => ({index, rest: value - Math.floor(value)}))
        .sort((a, b) => b.rest - a.rest)
        .forEach(({index}) => {
            if (left > 0) {
                floors[index] += 1;
                left -= 1;
            }
        });
    return floors;
}

/**
 * Whole-number ticks from 0 up to the first multiple of the step that covers `max`; at most `limit` steps. Counts of
 * students are never drawn with fractional ticks.
 */
export function countTicks(max: number, limit = 5): {ticks: number[]; top: number} {
    const peak = Math.max(1, Math.ceil(max));
    const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000];
    const step = steps.find(candidate => Math.ceil(peak / candidate) <= limit) ?? peak;
    const count = Math.ceil(peak / step);
    const ticks = Array.from({length: count + 1}, (_, index) => index * step);
    return {ticks, top: ticks[ticks.length - 1]};
}

/** One CSV document (UTF-8 with a BOM so that Excel reads the accents). */
export function toCsv(rows: Array<Array<string | number>>): string {
    const cell = (value: string | number) => {
        const text = String(value);
        return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    return '\ufeff' + rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
