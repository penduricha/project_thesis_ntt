// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Summary of attempt (mod/quiz/summary.php): the page a student sees just before submitting.
 *
 * Presentation only. Every figure comes from Moodle's own table of questions (quizSummaryData.ts); the "Return to attempt"
 * and "Submit all and finish" forms, the confirmation dialogue Moodle shows before submitting and the countdown are
 * Moodle's own and stay where they are. React owns the one element it creates (above the table) and one attribute on
 * Moodle's table wrapper, both removed again on unmount. Without this script the page is Moodle's, restyled by theme CSS.
 *
 * One card above the table:
 *  - a banner that says whether anything is still unanswered, with a link to the first such question;
 *  - how many questions are answered, not answered and flagged, with a progress bar;
 *  - every question as a numbered chip that links where Moodle's table links (state by colour, icon and wording, never by
 *    colour alone), grouped by section when the quiz has named sections, with a key to the symbols;
 *  - a button that shows or hides Moodle's table (hidden at first: the chips carry the same information, and a long quiz
 *    would otherwise push the submit button far down the page).
 *
 * @module theme_ntt/QuizSummary
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useMemo, useState, type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {makeFormatters, tpl, type Formatters} from './quizReportModel';
import {readSummary, type Kind, type Question, type Summary} from './quizSummaryData';

/** Every user-visible word. The theme passes them in from its language files; these are the English fallbacks. */
export const DEFAULT_STRINGS = {
    overview: 'Attempt overview',
    banner_todo: 'Some questions are not answered yet.',
    banner_done: 'All questions are answered.',
    banner_info: 'Check the status of your questions before you submit.',
    go_first: 'Go to question {$a}',
    answered: 'Answered',
    unanswered: 'Not answered',
    flagged: 'Flagged',
    questions: 'Questions',
    show_details: 'Show question details',
    hide_details: 'Hide question details',
};

export type Strings = typeof DEFAULT_STRINGS;

type Tone = 'todo' | 'done' | 'info';

/** How a chip looks. A question without a recognised state, or closed without an answer, gets the plain "todo" look. */
type Look = 'todo' | 'incomplete' | 'saved' | 'correct' | 'partial' | 'wrong';

const LOOK: Record<Kind, Look> = {
    todo: 'todo',
    incomplete: 'incomplete',
    skipped: 'todo',
    unknown: 'todo',
    saved: 'saved',
    correct: 'correct',
    partial: 'partial',
    wrong: 'wrong',
};

/** The order of the key under the chips. */
const LOOK_ORDER: Look[] = ['saved', 'todo', 'incomplete', 'correct', 'partial', 'wrong'];

// ---------------------------------------------------------------------------------------------------------------------
// Icons (decorative: the words next to them say the same)
// ---------------------------------------------------------------------------------------------------------------------

function Svg({children, size = 16, box = 16}: {children: ReactNode; size?: number; box?: number}) {
    return (
        <svg viewBox={`0 0 ${box} ${box}`} width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            {children}
        </svg>
    );
}

/** The small symbol on a chip: a tick when answered, a cross when wrong, half a disc when partly right, "!" when incomplete. */
function Mark({look}: {look: Look}) {
    switch (look) {
        case 'saved':
        case 'correct':
            return <Svg><path d="M3.5 8.5l3 3 6-6.5" /></Svg>;
        case 'wrong':
            return <Svg><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></Svg>;
        case 'incomplete':
            return <Svg><path d="M8 3.5v5.5M8 12.2v.1" strokeWidth="2.2" /></Svg>;
        case 'partial':
            return (
                <Svg>
                    <circle cx="8" cy="8" r="5.2" />
                    <path d="M8 2.8a5.2 5.2 0 0 1 0 10.4z" fill="currentColor" stroke="none" />
                </Svg>
            );
        default:
            return null;
    }
}

function Flag() {
    return (
        <Svg>
            <path d="M3.6 14.5v-13" />
            <path d="M4.4 2h8.2l-2.2 3.4 2.2 3.4H4.4z" fill="currentColor" stroke="none" />
        </Svg>
    );
}

function Chevron() {
    return <Svg size={14}><path d="M6 3l5 5-5 5" /></Svg>;
}

function BannerIcon({tone}: {tone: Tone}) {
    return (
        <Svg size={22} box={20}>
            {tone === 'todo' && <><path d="M10 3.2l7.6 13.2H2.4z" /><path d="M10 8.2v3.9M10 14.4v.1" /></>}
            {tone === 'done' && <><circle cx="10" cy="10" r="7.6" /><path d="M6.4 10.2l2.7 2.7 4.6-5.1" /></>}
            {tone === 'info' && <><circle cx="10" cy="10" r="7.6" /><path d="M10 9.2v4.3M10 6.5v.1" /></>}
        </Svg>
    );
}

// ---------------------------------------------------------------------------------------------------------------------
// The card
// ---------------------------------------------------------------------------------------------------------------------

interface CardProps {
    summary: Summary;
    strings: Strings;
    f: Formatters;
    open: boolean;
    onToggle: () => void;
}

function toneOf(summary: Summary): Tone {
    const {answered, unanswered, total} = summary.counts;
    if (unanswered === 0 && answered === total) {
        return 'done';
    }
    // The warning only makes sense while the student can still go back: in a sequential quiz, or once the attempt is overdue,
    // the numbers are shown but there is nothing to act on.
    return unanswered > 0 && summary.canNavigate ? 'todo' : 'info';
}

function Banner({summary, strings: s}: Pick<CardProps, 'summary' | 'strings'>) {
    const tone = toneOf(summary);
    const text = tone === 'todo' ? s.banner_todo : tone === 'done' ? s.banner_done : s.banner_info;
    const next = tone === 'todo' ? summary.next : null;
    return (
        <div className={`ntt-qs-banner ntt-qs-banner--${tone}`}>
            <span className="ntt-qs-banner-icon"><BannerIcon tone={tone} /></span>
            <p className="ntt-qs-banner-text">{text}</p>
            {next && next.href && (
                <a className="ntt-qs-go" href={next.href}>
                    {tpl(s.go_first, {a: next.label})}
                    <Chevron />
                </a>
            )}
        </div>
    );
}

function Stats({summary, strings: s, f}: Pick<CardProps, 'summary' | 'strings' | 'f'>) {
    const {answered, unanswered, flagged, total} = summary.counts;
    const share = total > 0 ? Math.round((answered / total) * 100) : 0;
    const stats: Array<[string, number, string]> = [
        ['answered', answered, s.answered],
        ['unanswered', unanswered, s.unanswered],
        ['flagged', flagged, s.flagged],
    ];
    return (
        <div className="ntt-qs-figures">
            <ul className="ntt-qs-stats" role="list">
                {stats.map(([name, value, label]) => (
                    <li key={name} className={`ntt-qs-stat ntt-qs-stat--${name}${value === 0 ? ' ntt-qs-stat--zero' : ''}`}>
                        <span className="ntt-qs-stat-value">{f.int(value)}</span>
                        <span className="ntt-qs-stat-label">{label}</span>
                    </li>
                ))}
            </ul>
            <div className="ntt-qs-progress" aria-hidden="true">
                <span className="ntt-qs-progress-track">
                    <span className="ntt-qs-progress-fill" style={{width: `${share}%`}} />
                </span>
                <span className="ntt-qs-progress-text">{f.int(answered)} / {f.int(total)}</span>
            </div>
        </div>
    );
}

/** What a screen reader says for a chip after the number: Moodle's status wording, the marks when shown, and the flag. */
function describe(question: Question, summary: Summary, s: Strings): string {
    const parts = [question.status];
    if (question.marks !== '') {
        parts.push(summary.marksHeader !== '' ? `${summary.marksHeader} ${question.marks}` : question.marks);
    }
    if (question.flagged) {
        parts.push(s.flagged);
    }
    return parts.filter(Boolean).join(', ');
}

function Chip({question, summary, strings: s}: {question: Question; summary: Summary; strings: Strings}) {
    const look = LOOK[question.kind];
    const className = `ntt-qs-chip ntt-qs-look--${look}${question.flagged ? ' ntt-qs-chip--flagged' : ''}`;
    const inner = (
        <>
            {summary.questionHeader !== '' && <span className="visually-hidden">{summary.questionHeader} </span>}
            <span className="ntt-qs-chip-number">{question.label}</span>
            <span className="visually-hidden">{`, ${describe(question, summary, s)}`}</span>
            <span className="ntt-qs-chip-mark" aria-hidden="true"><Mark look={look} /></span>
            {question.flagged && <span className="ntt-qs-chip-flag" aria-hidden="true"><Flag /></span>}
        </>
    );
    return question.href
        ? <a className={className} href={question.href}>{inner}</a>
        : <span className={`${className} ntt-qs-chip--static`}>{inner}</span>;
}

/** The symbols that really occur, each with the words Moodle (or the theme) uses for it. */
function Key({summary, strings: s}: Pick<CardProps, 'summary' | 'strings'>) {
    const items = useMemo(() => {
        const found = new Map<Look, string>();
        summary.questions.forEach(question => {
            const look = LOOK[question.kind];
            if (!found.has(look)) {
                found.set(look, look === 'saved' ? s.answered : look === 'todo' ? s.unanswered : question.status);
            }
        });
        return LOOK_ORDER.filter(look => found.has(look)).map(look => ({look, text: found.get(look) as string}));
    }, [summary, s]);

    return (
        <ul className="ntt-qs-key" role="list">
            {items.map(({look, text}) => (
                <li key={look}>
                    <span className={`ntt-qs-key-mark ntt-qs-look--${look}`} aria-hidden="true"><Mark look={look} /></span>
                    {text}
                </li>
            ))}
            {summary.counts.flagged > 0 && (
                <li>
                    <span className="ntt-qs-key-mark ntt-qs-key-mark--flag" aria-hidden="true"><Flag /></span>
                    {s.flagged}
                </li>
            )}
        </ul>
    );
}

function Questions({summary, strings: s, open, onToggle}: Omit<CardProps, 'f'>) {
    // Titles are shown when the quiz has named sections, or more than one: a lone unnamed section needs no heading.
    const titled = summary.sections.length > 1 || summary.sections.some(section => section.title !== '');
    return (
        <div className="ntt-qs-questions">
            <div className="ntt-qs-qhead">
                <h4 className="ntt-qs-qtitle">{s.questions}</h4>
                <button type="button" className="ntt-qs-toggle" aria-expanded={open} aria-controls={summary.wrap.id}
                    onClick={onToggle}>
                    {open ? s.hide_details : s.show_details}
                    <span className="ntt-qs-toggle-icon"><Chevron /></span>
                </button>
            </div>
            {summary.sections.map((section, at) => (
                <div key={at} className="ntt-qs-section">
                    {titled && section.title !== '' && <h5 className="ntt-qs-section-title">{section.title}</h5>}
                    <ul className="ntt-qs-chips" role="list">
                        {section.questions.map(question => (
                            <li key={question.key}><Chip question={question} summary={summary} strings={s} /></li>
                        ))}
                    </ul>
                </div>
            ))}
            <Key summary={summary} strings={s} />
        </div>
    );
}

function Card(props: CardProps) {
    return (
        <section className="ntt-qs-card" aria-label={props.strings.overview}>
            <Banner summary={props.summary} strings={props.strings} />
            <Stats summary={props.summary} strings={props.strings} f={props.f} />
            <Questions summary={props.summary} strings={props.strings} open={props.open} onToggle={props.onToggle} />
        </section>
    );
}

interface Mounted {
    slot: HTMLElement;
    summary: Summary;
}

export default function QuizSummary(props: {strings?: Partial<Strings>}) {
    const strings = useMemo<Strings>(() => ({...DEFAULT_STRINGS, ...props.strings}), [props.strings]);
    const [mounted, setMounted] = useState<Mounted | null>(null);
    const [open, setOpen] = useState(false);

    useEffect(() => {
        const body = document.body;
        const main = document.querySelector<HTMLElement>('[role="main"]');
        const summary = body.id === 'page-mod-quiz-summary' && main ? readSummary(document) : null;
        if (!main || !summary) {
            // The page scripts add "pending" to hide the plain page for a moment; whatever happens, remove it.
            body.classList.remove('ntt-qs-pending');
            return;
        }

        const slot = document.createElement('div');
        slot.className = 'ntt-qs-slot';
        summary.wrap.before(slot);
        // The button needs something to point at; Moodle's wrapper has no id.
        const ownId = summary.wrap.id === '';
        if (ownId) {
            summary.wrap.id = 'ntt-qs-details';
        }
        summary.wrap.setAttribute('data-ntt-qs-hidden', '');
        body.classList.add('ntt-qs-on');
        setMounted({slot, summary});

        return () => {
            slot.remove();
            summary.wrap.removeAttribute('data-ntt-qs-hidden');
            if (ownId) {
                summary.wrap.removeAttribute('id');
            }
            body.classList.remove('ntt-qs-on');
            setMounted(null);
        };
    }, []);

    // "Pending" stays until the card is in the page, so the plain page never shows for a frame before it.
    useEffect(() => {
        if (mounted) {
            document.body.classList.remove('ntt-qs-pending');
        }
    }, [mounted]);

    useEffect(() => {
        if (mounted) {
            if (open) {
                mounted.summary.wrap.removeAttribute('data-ntt-qs-hidden');
            } else {
                mounted.summary.wrap.setAttribute('data-ntt-qs-hidden', '');
            }
        }
    }, [mounted, open]);

    const locale = document.documentElement.lang || undefined;
    const f = useMemo(() => makeFormatters(locale, 0), [locale]);
    if (!mounted) {
        return null;
    }
    return createPortal(
        <Card summary={mounted.summary} strings={strings} f={f} open={open} onToggle={() => setOpen(value => !value)} />,
        mounted.slot
    );
}
