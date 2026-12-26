// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Quiz report dashboard: turns the figures read by quizReportData into what the screen shows (summary tiles and the
 * specification of every chart, table and CSV file). No DOM and no React here, so it can be tested on its own.
 *
 * @module theme_ntt/quizReportModel
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {
    LEVEL_MIN, TIER_MIN, bandGroupSize, countTicks, extremes, levelsFromQuestions, mergeBands, shares, tiersFromBands,
    type ReportData,
} from './quizReportData';
import type {PieSpec, XYPoint, XYSpec} from './quizReportCharts';

/** Every user-visible word. The theme passes them in from its language files; these are the English fallbacks. */
export const DEFAULT_STRINGS = {
    title: 'Results overview',
    options: 'Report options',
    kpi_attempts: 'Attempts',
    kpi_attempts_hint: '{$a} graded',
    kpi_students: 'Students with a grade',
    kpi_students_hint: 'Grading method: {$a}',
    kpi_average: 'Average grade',
    kpi_average_hint: '{$a} of the maximum',
    kpi_pass: 'Scored 50% or more',
    kpi_pass_hint: '{$a->count} of {$a->total} students',
    kpi_hardest: 'Hardest question',
    kpi_hardest_hint: '{$a->pct} on average. Easiest: {$a->easy}',
    ds_distribution: 'Grade distribution',
    ds_questions: 'Average per question',
    type_bar: 'Columns',
    type_line: 'Line',
    type_pie: 'Pie',
    chart_type: 'Chart type',
    data_shown: 'Data shown',
    export_png: 'Save image (PNG)',
    export_csv: 'Download data (CSV)',
    show_table: 'Show data table',
    students: 'Students',
    average: 'Average',
    questions: 'Questions',
    x_grade: 'Grade (out of {$a})',
    x_question: 'Question',
    tier_high: 'Excellent',
    tier_good: 'Good',
    tier_fair: 'Average',
    tier_low: 'Weak',
    level_easy: 'Easy',
    level_medium: 'Medium',
    level_hard: 'Hard',
    fig_distribution: 'Grade distribution',
    fig_distribution_sub: 'Number of students in each grade range, by final grade. The dashed line is the average grade.',
    fig_tiers: 'Students by tier',
    fig_tiers_sub: 'Share of students by tier of the maximum grade.',
    fig_questions: 'Average mark per question',
    fig_questions_sub: 'Average mark as a percentage of each question\'s maximum. The dashed line is the overall average.',
    fig_levels: 'Questions by difficulty',
    fig_levels_sub: 'Share of questions by average success rate.',
    col_range: 'Grade range',
    col_students: 'Students',
    col_share: 'Share',
    col_question: 'Question',
    col_average: 'Average mark',
    col_max: 'Maximum mark',
    col_percent: 'Average, % of maximum',
    col_tier: 'Tier',
    col_class: 'Class',
    col_questions: 'Questions',
    note_bin: 'Each bar (or point) covers grades in a range of width {$a}.',
    approximate: 'Tiers are approximate: a grade range that straddles a limit is placed by its midpoint.',
    empty: 'There is no grade to chart yet.',
};

export type Strings = typeof DEFAULT_STRINGS;

export function tpl(text: string, values: Record<string, string | number>): string {
    return text.replace(/\{\$a(?:->(\w+))?\}/g, (_match, key?: string) => String(values[key ?? 'a'] ?? ''));
}

export interface Formatters {
    int: (value: number) => string;
    grade: (value: number) => string;
    mark: (value: number) => string;
    average: (value: number) => string;
    percent: (share: number) => string;
}

export function makeFormatters(locale: string | undefined, averageDecimals: number): Formatters {
    const make = (min: number, max: number) => {
        try {
            return new Intl.NumberFormat(locale, {minimumFractionDigits: min, maximumFractionDigits: max});
        } catch {
            return new Intl.NumberFormat(undefined, {minimumFractionDigits: min, maximumFractionDigits: max});
        }
    };
    const integer = make(0, 0);
    const grade = make(0, 2);
    const average = make(averageDecimals, averageDecimals);
    return {
        int: value => integer.format(value),
        grade: value => grade.format(value),
        mark: value => grade.format(value),
        average: value => average.format(value),
        // Never "0%" for something that exists, never "100%" for something that is not complete.
        percent: share => {
            const rounded = Math.round(share * 100);
            const safe = share > 0 && rounded === 0 ? 1 : share < 1 && rounded === 100 ? 99 : rounded;
            return `${integer.format(safe)}%`;
        },
    };
}

export interface View {
    title: string;
    subtitle: string;
    xy?: XYSpec;
    pie?: PieSpec;
    table: {head: string[]; rows: string[][]};
    csv: Array<Array<string | number>>;
    /** File name stem (no extension) for downloads. */
    file: string;
    /** Footnote under the chart. */
    note?: string;
}

export type ChartType = 'bar' | 'line' | 'pie';

export interface Dataset {
    id: 'distribution' | 'questions';
    tab: string;
    views: Record<ChartType, View>;
}

export interface Kpi {
    id: string;
    label: string;
    value: string;
    unit?: string;
    hint?: string;
}

function sharesOf(counts: number[]): number[] {
    return shares(counts);
}

export function buildDistribution(data: ReportData, s: Strings, f: Formatters): Dataset | null {
    const {maxGrade, students} = data;
    if (!data.bands.length || !maxGrade || students <= 0) {
        return null;
    }
    // With few students most of Moodle's ~20 bands are empty: draw wider bars. The tiers below use the original bands.
    const bands = mergeBands(data.bands, bandGroupSize(data.bands.length, students));
    const total = bands.length;
    const first = bands[0].lo;
    const last = bands[total - 1].hi;
    const span = last - first;
    const peak = Math.max(...bands.map(band => band.count));
    const {ticks: yTicks} = countTicks(peak);
    const share = (count: number) => (students > 0 ? count / students : 0);

    const points: XYPoint[] = bands.map(band => ({
        title: `${f.grade(band.lo)} \u2013 ${f.grade(band.hi)}`,
        value: band.count,
        lines: [`${s.students}: ${f.int(band.count)} (${f.percent(share(band.count))})`],
    }));
    const edges = [...bands.map(band => band.lo), last];
    const ticks = edges.map((value, index) => ({pos: ((value - first) / span) * total, label: f.grade(value), index}));

    const average = data.avgGrade;
    const ref = average !== null && average >= first && average <= last
        ? {axis: 'x' as const, pos: ((average - first) / span) * total, label: `${s.average}: ${f.average(average)}`}
        : undefined;
    const top = peak > 0 ? bands.findIndex(band => band.count === peak) : -1;
    const spec = (kind: 'bar' | 'line'): XYSpec => ({
        kind,
        points,
        ticks,
        xTitle: tpl(s.x_grade, {a: f.grade(maxGrade)}),
        yTicks,
        yFormat: f.int,
        ref,
        marks: top >= 0 ? [{index: top, label: f.int(peak)}] : [],
        ariaLabel: `${s.fig_distribution}. ${s.students}: ${f.int(students)}`,
    });

    const rangeText = (band: {lo: number; hi: number}) => `${f.grade(band.lo)} \u2013 ${f.grade(band.hi)}`;
    const xyTable = {
        head: [s.col_range, s.col_students, s.col_share],
        rows: bands.map(band => [rangeText(band), f.int(band.count), f.percent(share(band.count))]),
    };
    const xyCsv: Array<Array<string | number>> = [
        [s.col_range, 'from', 'to', s.col_students, `${s.col_share} (%)`],
        ...bands.map(band => [
            rangeText(band), band.lo, band.hi, band.count, Math.round(share(band.count) * 1000) / 10,
        ]),
    ];
    const xyView = (kind: 'bar' | 'line'): View => ({
        title: s.fig_distribution,
        subtitle: s.fig_distribution_sub,
        xy: spec(kind),
        table: xyTable,
        csv: xyCsv,
        file: 'grade-distribution',
        note: tpl(s.note_bin, {a: f.grade(bands[0].hi - bands[0].lo)}),
    });

    const {counts, approximate} = tiersFromBands(data.bands, maxGrade);
    const percents = sharesOf(counts);
    const names = [s.tier_high, s.tier_good, s.tier_fair, s.tier_low];
    const slices = TIER_MIN.map((min, index) => {
        const upper = index === 0 ? 1 : TIER_MIN[index - 1];
        return {
            id: `tier${index}`,
            name: names[index],
            range: `${f.grade(min * maxGrade)} \u2013 ${f.grade(upper * maxGrade)}`,
            value: counts[index],
            percent: percents[index],
            detail: `${s.students}: ${f.int(counts[index])} (${percents[index]}%)`,
        };
    });
    const pieView: View = {
        title: s.fig_tiers,
        subtitle: s.fig_tiers_sub,
        pie: {slices, colors: [], ariaLabel: `${s.fig_tiers}. ${s.students}: ${f.int(students)}`},
        table: {
            head: [s.col_tier, s.col_range, s.col_students, s.col_share],
            rows: slices.map(slice => [slice.name, slice.range, f.int(slice.value), `${slice.percent}%`]),
        },
        csv: [
            [s.col_tier, s.col_range, s.col_students, `${s.col_share} (%)`],
            ...slices.map(slice => [slice.name, slice.range, slice.value, slice.percent]),
        ],
        file: 'grade-tiers',
        note: approximate ? s.approximate : undefined,
    };

    return {id: 'distribution', tab: s.ds_distribution, views: {bar: xyView('bar'), line: xyView('line'), pie: pieView}};
}

export function buildQuestions(data: ReportData, s: Strings, f: Formatters): Dataset | null {
    const {questions} = data;
    if (!questions.length) {
        return null;
    }
    const points: XYPoint[] = questions.map(question => ({
        title: question.label,
        value: question.pct * 100,
        lines: [`${s.average}: ${f.mark(question.avg)} / ${f.mark(question.max)} (${f.percent(question.pct)})`],
    }));
    const ticks = questions.map((question, index) => ({pos: index + 0.5, label: String(question.n), index}));
    const sumAverage = questions.reduce((sum, question) => sum + question.avg, 0);
    const sumMax = questions.reduce((sum, question) => sum + question.max, 0);
    const overall = sumMax > 0 ? sumAverage / sumMax : 0;
    const edge = extremes(questions);
    const marks = questions.length > 1 && questions[edge.hardest].pct !== questions[edge.easiest].pct
        ? [edge.hardest, edge.easiest].map(index => {
            const question = questions[index];
            return {index, label: `${question.label}: ${f.percent(question.pct)}`};
        })
        : [];
    const spec = (kind: 'bar' | 'line'): XYSpec => ({
        kind,
        points,
        ticks,
        xTitle: s.x_question,
        yTicks: [0, 25, 50, 75, 100],
        yFormat: value => `${value}%`,
        ref: {axis: 'y', pos: overall * 100, label: `${s.average}: ${f.percent(overall)}`},
        marks,
        ariaLabel: `${s.fig_questions}. ${s.questions}: ${f.int(questions.length)}`,
    });
    const table = {
        head: [s.col_question, s.col_average, s.col_max, s.col_percent],
        rows: questions.map(question => [
            question.label, f.mark(question.avg), f.mark(question.max), f.percent(question.pct),
        ]),
    };
    const csv: Array<Array<string | number>> = [
        [s.col_question, s.col_average, s.col_max, `${s.col_percent} (%)`],
        ...questions.map(question => [
            question.label, question.avg, question.max, Math.round(question.pct * 1000) / 10,
        ]),
    ];
    const xyView = (kind: 'bar' | 'line'): View => ({
        title: s.fig_questions,
        subtitle: s.fig_questions_sub,
        xy: spec(kind),
        table,
        csv,
        file: 'question-averages',
    });

    const counts = levelsFromQuestions(questions);
    const percents = sharesOf(counts);
    const names = [s.level_easy, s.level_medium, s.level_hard];
    const ranges = [
        `\u2265 ${Math.round(LEVEL_MIN[0] * 100)}%`,
        `${Math.round(LEVEL_MIN[1] * 100)}\u2013${Math.round(LEVEL_MIN[0] * 100)}%`,
        `< ${Math.round(LEVEL_MIN[1] * 100)}%`,
    ];
    const slices = LEVEL_MIN.map((_min, index) => ({
        id: `level${index}`,
        name: names[index],
        range: ranges[index],
        value: counts[index],
        percent: percents[index],
        detail: `${s.questions}: ${f.int(counts[index])} (${percents[index]}%)`,
    }));
    const pieView: View = {
        title: s.fig_levels,
        subtitle: s.fig_levels_sub,
        pie: {slices, colors: [], ariaLabel: `${s.fig_levels}. ${s.questions}: ${f.int(questions.length)}`},
        table: {
            head: [s.col_class, s.col_average, s.col_questions, s.col_share],
            rows: slices.map(slice => [slice.name, slice.range, f.int(slice.value), `${slice.percent}%`]),
        },
        csv: [
            [s.col_class, s.col_average, s.col_questions, `${s.col_share} (%)`],
            ...slices.map(slice => [slice.name, slice.range, slice.value, slice.percent]),
        ],
        file: 'question-difficulty',
    };

    return {id: 'questions', tab: s.ds_questions, views: {bar: xyView('bar'), line: xyView('line'), pie: pieView}};
}

export function buildKpis(data: ReportData, s: Strings, f: Formatters): Kpi[] {
    const kpis: Kpi[] = [];
    const attempts = data.attempts ?? data.graded;
    if (attempts !== null) {
        kpis.push({
            id: 'attempts',
            label: s.kpi_attempts,
            value: f.int(attempts),
            hint: data.graded !== null && data.attempts !== null ? tpl(s.kpi_attempts_hint, {a: f.int(data.graded)}) : undefined,
        });
    }
    if (data.students > 0) {
        kpis.push({
            id: 'students',
            label: s.kpi_students,
            value: f.int(data.students),
            hint: data.gradingMethod ? tpl(s.kpi_students_hint, {a: data.gradingMethod}) : undefined,
        });
    }
    if (data.avgGrade !== null) {
        kpis.push({
            id: 'average',
            label: s.kpi_average,
            value: f.average(data.avgGrade),
            unit: data.maxGrade ? `/ ${f.grade(data.maxGrade)}` : undefined,
            hint: data.maxGrade ? tpl(s.kpi_average_hint, {a: f.percent(data.avgGrade / data.maxGrade)}) : undefined,
        });
    }
    if (data.bands.length && data.maxGrade && data.students > 0) {
        const {counts} = tiersFromBands(data.bands, data.maxGrade);
        const passed = counts[0] + counts[1] + counts[2];
        kpis.push({
            id: 'pass',
            label: s.kpi_pass,
            value: f.percent(passed / data.students),
            hint: tpl(s.kpi_pass_hint, {count: f.int(passed), total: f.int(data.students)}),
        });
    }
    if (data.questions.length > 1) {
        const edge = extremes(data.questions);
        const hardest = data.questions[edge.hardest];
        const easiest = data.questions[edge.easiest];
        kpis.push({
            id: 'hardest',
            label: s.kpi_hardest,
            value: hardest.label,
            hint: tpl(s.kpi_hardest_hint, {
                pct: f.percent(hardest.pct),
                easy: `${easiest.label} (${f.percent(easiest.pct)})`,
            }),
        });
    }
    return kpis;
}
