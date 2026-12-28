// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Quiz landing page (mod/quiz/view.php): a summary card and a compact table of attempts.
 *
 * Presentation only. Every figure comes from what Moodle has already printed on the page (quizLandingData.ts). The start /
 * continue / preview button, its confirmation dialogue and the review links are Moodle's own and stay where they are; theme
 * CSS turns the button's bar into the footer of the summary card. React owns the two elements it creates (one above the
 * button, one where Moodle's list of attempt cards was) and a data attribute on the Moodle nodes it replaces, all removed
 * again on unmount. Without this script the page is exactly Moodle's, restyled by theme CSS.
 *
 *  - summary card: the quiz rules (time limit, grading method, ...), the headline grade as a ring, a banner while an attempt
 *    is open, from two graded attempts on a small column chart of the grades, and for teachers the attempt count as a link
 *    to the results report;
 *  - attempts: one table row per attempt (state, dates, marks, grade with a small meter, review link).
 *
 * @module theme_ntt/QuizLanding
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useMemo, useState, type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {looksLikeDate, readLanding, type Attempt, type Landing, type StateNames} from './quizLandingData';
import {makeFormatters, type Formatters} from './quizReportModel';

/** Every user-visible word. The theme passes them in from its language files; these are the English fallbacks. */
export const DEFAULT_STRINGS = {
    summary: 'Quiz summary',
    grade_label: 'Your grade',
    attempts_made: 'Attempts made',
    open_report: 'Open results report',
    none: 'You have not attempted this quiz yet.',
    attempts_title: 'Your attempts',
    trend: 'Grade by attempt',
    col_attempt: 'Attempt',
    col_actions: 'Actions',
    // The names Moodle itself prints in the "Status" row (quiz language pack), so the states are recognised in any language.
    state_inprogress: 'In progress',
    state_overdue: 'Overdue',
    state_finished: 'Finished',
    state_abandoned: 'Never submitted',
};

export type Strings = typeof DEFAULT_STRINGS;

const RING_RADIUS = 52;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
/** A heading longer than this is a sentence rather than a name ("Your final grade for this quiz is"), so a short label is used. */
const LABEL_MAX = 32;

const Chevron = () => (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
        strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M6 3l5 5-5 5" />
    </svg>
);

interface HeroProps {
    landing: Landing;
    strings: Strings;
    f: Formatters;
}

function GradeRing({landing, strings: s, f}: HeroProps) {
    const grade = landing.grade;
    if (!grade) {
        return null;
    }
    const arc = (grade.percent / 100) * RING_LENGTH;
    const label = grade.label !== '' && grade.label.length <= LABEL_MAX ? grade.label : s.grade_label;
    return (
        <div className="ntt-ql-grade">
            <div className="ntt-ql-ring" role="img" aria-label={grade.caption}>
                <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
                    <circle className="ntt-ql-ring-track" cx="60" cy="60" r={RING_RADIUS} fill="none" strokeWidth="10" />
                    {arc > 0.5 && (
                        <circle className="ntt-ql-ring-arc" cx="60" cy="60" r={RING_RADIUS} fill="none" strokeWidth="10"
                            strokeLinecap="round" strokeDasharray={`${arc} ${RING_LENGTH}`} />
                    )}
                </svg>
                <div className="ntt-ql-ring-text" aria-hidden="true">
                    <span className={`ntt-ql-ring-value${grade.valueText.length > 6 ? ' ntt-ql-ring-value--long' : ''}`}>
                        {grade.valueText}
                    </span>
                    <span className="ntt-ql-ring-max">/ {grade.maxText}</span>
                </div>
            </div>
            <p className="ntt-ql-grade-label">{label}</p>
            <p className="ntt-ql-grade-percent">{f.percent(grade.percent / 100)}</p>
        </div>
    );
}

function Counter({landing, strings: s}: HeroProps) {
    const counter = landing.counter;
    if (!counter) {
        return null;
    }
    return (
        <a className="ntt-ql-counter" href={counter.href}>
            <span className="ntt-ql-counter-value">{counter.value}</span>
            <span className="ntt-ql-counter-label">{counter.label}</span>
            {counter.detail !== '' && <span className="ntt-ql-counter-detail">{counter.detail}</span>}
            <span className="ntt-ql-counter-go">
                {s.open_report}
                <Chevron />
            </span>
        </a>
    );
}

/** The banner shown while an attempt is open: its state, its name and when it started. */
function LiveAttempt({attempt}: {attempt: Attempt}) {
    const state = attempt.stateCell >= 0 ? attempt.cells[attempt.stateCell].text : '';
    const started = attempt.cells.find((cell, index) => index !== attempt.stateCell && looksLikeDate(cell.text))?.text;
    return (
        <p className={`ntt-ql-live ntt-ql-live--${attempt.state}`}>
            <span className="ntt-ql-dot" aria-hidden="true" />
            <strong>{state}</strong>
            <span>{[attempt.name, started].filter(Boolean).join(' \u00b7 ')}</span>
        </p>
    );
}

function Hero(props: HeroProps) {
    const {landing, strings: s, f} = props;
    const live = landing.attempts.find(attempt => attempt.state === 'inprogress' || attempt.state === 'overdue');
    const aside = landing.grade ? <GradeRing {...props} /> : landing.counter ? <Counter {...props} /> : null;
    const made = landing.counter ? null : landing.attempts.length;
    const none = landing.attempts.length === 0 && !landing.counter && landing.canStart;
    const points = trendPoints(landing.attempts);
    // "Label: value" lines are the facts; sentences without a label (a reminder about the quiz password) are notes below them.
    const pairs = landing.facts.filter(fact => fact.label !== '');
    const notes = landing.facts.filter(fact => fact.label === '');

    return (
        <section
            className={`ntt-ql-hero${aside ? ' ntt-ql-hero--aside' : ''}${points.length >= 2 ? ' ntt-ql-hero--trend' : ''}`}
            aria-label={s.summary}
        >
            {aside && <div className="ntt-ql-aside">{aside}</div>}
            <div className="ntt-ql-main">
                {live && <LiveAttempt attempt={live} />}
                {(pairs.length > 0 || made) && (
                    <ul className="ntt-ql-facts">
                        {pairs.map((fact, index) => (
                            <li key={index} className="ntt-ql-fact">
                                <span className="ntt-ql-fact-label">{fact.label}</span>
                                <span className="ntt-ql-fact-value">{fact.value}</span>
                            </li>
                        ))}
                        {made ? (
                            <li className="ntt-ql-fact">
                                <span className="ntt-ql-fact-label">{s.attempts_made}</span>
                                <span className="ntt-ql-fact-value">{f.int(made)}</span>
                            </li>
                        ) : null}
                    </ul>
                )}
                {notes.length > 0 && (
                    <ul className="ntt-ql-notes">
                        {notes.map((fact, index) => <li key={index}>{fact.value}</li>)}
                    </ul>
                )}
                {none && <p className="ntt-ql-none">{s.none}</p>}
            </div>
            {points.length >= 2 && (
                <div className="ntt-ql-trendbox">
                    <p className="ntt-ql-fact-label">{s.trend}</p>
                    <Trend points={points} strings={s} f={f} />
                </div>
            )}
        </section>
    );
}

// ---------------------------------------------------------------------------------------------------------------------
// Attempts
// ---------------------------------------------------------------------------------------------------------------------

/** "Monday, 14 December 2026, 2:44 AM" gives the day and the time of day on two lines; anything else stays whole. */
function splitDate(text: string): [string, string] | null {
    const at = text.lastIndexOf(',');
    if (at < 0) {
        return null;
    }
    const time = text.slice(at + 1).trim();
    return /^\d{1,2}[:.]\d{2}/.test(time) ? [text.slice(0, at).trim(), time] : null;
}

function CellContent({attempt, index}: {attempt: Attempt; index: number}): ReactNode {
    const cell = attempt.cells[index];
    if (index === attempt.stateCell && attempt.state) {
        return (
            <span className={`ntt-ql-state ntt-ql-state--${attempt.state}`}>
                <span className="ntt-ql-dot" aria-hidden="true" />
                {cell.text}
            </span>
        );
    }
    if (cell.text === '' || cell.text === '-') {
        return <span className="ntt-ql-empty">{'\u2013'}</span>;
    }
    if (looksLikeDate(cell.text)) {
        const pair = splitDate(cell.text);
        return pair ? (
            <span className="ntt-ql-date">
                <span>{pair[0]}</span>
                <span className="ntt-ql-time">{pair[1]}</span>
            </span>
        ) : cell.text;
    }
    if (index === attempt.gradeCell) {
        return (
            <span className="ntt-ql-gradecell">
                <span>
                    {cell.parts.map((part, at) => part.bold
                        ? <strong key={at}>{part.text}</strong>
                        : <span key={at}>{part.text}</span>)}
                </span>
                {attempt.percent !== null && (
                    <span className="ntt-ql-meter" aria-hidden="true">
                        <span style={{width: `${attempt.percent}%`}} />
                    </span>
                )}
            </span>
        );
    }
    return cell.text;
}

const BAR = 18;
const GAP = 10;
const PLOT = 64;
const TOP = 16;
const BASE = TOP + PLOT;
const MAX_BARS = 12;

/** A column whose top corners are rounded and whose foot sits square on the baseline. */
function columnPath(x: number, y: number, height: number): string {
    const r = Math.min(4, height / 2);
    return `M${x} ${y + height}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + BAR - r}Q${x + BAR} ${y} ${x + BAR} ${y + r}V${y + height}Z`;
}

/** The attempts that have a grade, oldest first (at most the last twelve). The chart needs two of them. */
function trendPoints(attempts: Attempt[]): Attempt[] {
    return attempts
        .filter(attempt => attempt.percent !== null)
        .sort((a, b) => a.number - b.number)
        .slice(-MAX_BARS);
}

/**
 * A small column chart of the grade of each attempt. One series, so no legend; each column stands in a track that shows the
 * full 0-100% scale, the best attempt and the latest one carry their value and every column has a tooltip. The table underneath lists every figure, so the picture is hidden from
 * assistive technology and described by one sentence instead.
 */
function Trend({points, strings: s, f}: {points: Attempt[]; strings: Strings; f: Formatters}) {
    const width = points.length * (BAR + GAP) - GAP;
    const height = BASE + 16;
    const best = points.reduce((top, item, at) => (item.percent as number) > (points[top].percent as number) ? at : top, 0);
    const text = (attempt: Attempt) => f.percent((attempt.percent as number) / 100);
    const description = `${s.trend}: ${points.map(attempt => `${attempt.name} ${text(attempt)}`).join(', ')}`;

    return (
        <figure className="ntt-ql-trend" role="img" aria-label={description}>
            <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">
                {points.map((attempt, at) => {
                    const x = at * (BAR + GAP);
                    const bar = Math.max(2, ((attempt.percent as number) / 100) * PLOT);
                    const labelled = at === best || at === points.length - 1;
                    return (
                        <g key={attempt.key}>
                            <title>{`${attempt.name}: ${attempt.gradeText ?? ''} (${text(attempt)})`}</title>
                            <path className="ntt-ql-trend-track" d={columnPath(x, TOP, PLOT)} />
                            <path className="ntt-ql-trend-bar" d={columnPath(x, BASE - bar, bar)} />
                            {labelled && (
                                <text className="ntt-ql-trend-value" x={x + BAR / 2} y={BASE - bar - 4} textAnchor="middle">
                                    {text(attempt)}
                                </text>
                            )}
                            <text className="ntt-ql-trend-x" x={x + BAR / 2} y={height - 2} textAnchor="middle">{attempt.number}</text>
                        </g>
                    );
                })}
            </svg>
        </figure>
    );
}

function Attempts({landing, strings: s}: HeroProps) {
    const labels = useMemo(() => {
        const seen: string[] = [];
        landing.attempts.forEach(attempt => attempt.cells.forEach(cell => {
            if (!seen.includes(cell.label)) {
                seen.push(cell.label);
            }
        }));
        return seen;
    }, [landing.attempts]);
    const title = landing.attemptsTitle || s.attempts_title;

    return (
        <section className="ntt-ql-attempts" aria-labelledby="ntt-ql-attempts-title">
            <h3 id="ntt-ql-attempts-title" className="ntt-ql-attempts-title">{title}</h3>
            <div className="ntt-ql-table-wrap">
                <table className="ntt-ql-table" role="table">
                    <thead>
                        <tr role="row">
                            <th scope="col" role="columnheader">{s.col_attempt}</th>
                            {labels.map(label => <th key={label} scope="col" role="columnheader">{label}</th>)}
                            <th scope="col" role="columnheader"><span className="visually-hidden">{s.col_actions}</span></th>
                        </tr>
                    </thead>
                    <tbody>
                        {landing.attempts.map(attempt => (
                            <tr key={attempt.key} role="row" className={`ntt-ql-row ntt-ql-row--${attempt.state ?? 'none'}`}>
                                <th scope="row" role="rowheader" data-label={s.col_attempt}>{attempt.name}</th>
                                {labels.map(label => {
                                    const index = attempt.cells.findIndex(cell => cell.label === label);
                                    return (
                                        <td key={label} role="cell" data-label={label} className={index < 0 ? 'ntt-ql-none-cell' : undefined}>
                                            {index >= 0 ? <CellContent attempt={attempt} index={index} /> : null}
                                        </td>
                                    );
                                })}
                                <td role="cell" className="ntt-ql-actions">
                                    {attempt.review ? (
                                        <a className="ntt-ql-review" href={attempt.review.href}
                                            title={attempt.review.title || undefined}>
                                            {attempt.review.text}
                                        </a>
                                    ) : attempt.note !== '' ? <span className="ntt-ql-note">{attempt.note}</span> : null}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );
}

interface Mounted {
    top: HTMLElement;
    bottom: HTMLElement | null;
    landing: Landing;
}

export default function QuizLanding(props: {strings?: Partial<Strings>}) {
    const strings = useMemo<Strings>(() => ({...DEFAULT_STRINGS, ...props.strings}), [props.strings]);
    const [mounted, setMounted] = useState<Mounted | null>(null);

    useEffect(() => {
        const body = document.body;
        const main = document.querySelector<HTMLElement>('[role="main"]');
        const states: StateNames = {
            inprogress: strings.state_inprogress,
            overdue: strings.state_overdue,
            finished: strings.state_finished,
            abandoned: strings.state_abandoned,
        };
        const landing = body.id === 'page-mod-quiz-view' && main ? readLanding(document, states) : null;
        if (!main || !landing) {
            // The page scripts add "pending" to hide the plain page for a moment; whatever happens, remove it.
            body.classList.remove('ntt-ql-pending');
            return;
        }

        const top = document.createElement('div');
        top.className = 'ntt-ql-slot';
        main.insertBefore(top, main.firstChild);
        let bottom: HTMLElement | null = null;
        if (landing.attemptsList) {
            bottom = document.createElement('div');
            bottom.className = 'ntt-ql-slot';
            landing.attemptsList.after(bottom);
        }
        landing.replaced.forEach(node => node.setAttribute('data-ntt-ql-hidden', ''));
        body.classList.add('ntt-ql-on');
        setMounted({top, bottom, landing});

        return () => {
            landing.replaced.forEach(node => node.removeAttribute('data-ntt-ql-hidden'));
            top.remove();
            bottom?.remove();
            body.classList.remove('ntt-ql-on');
            setMounted(null);
        };
    }, [strings]);

    // "Pending" stays until the card is in the page, so the plain page never shows for a frame before it.
    useEffect(() => {
        if (mounted) {
            document.body.classList.remove('ntt-ql-pending');
        }
    }, [mounted]);

    const locale = document.documentElement.lang || undefined;
    const f = useMemo(() => makeFormatters(locale, 0), [locale]);
    if (!mounted) {
        return null;
    }
    const shared = {landing: mounted.landing, strings, f};
    return (
        <>
            {createPortal(<Hero {...shared} />, mounted.top)}
            {mounted.bottom && createPortal(<Attempts {...shared} />, mounted.bottom)}
        </>
    );
}
