// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Quiz > Results > Grades: summary tiles and charts above Moodle's own report.
 *
 * Presentation only. Every number comes from what Moodle has already printed on the page (quizReportData.ts); the form,
 * the table, its sorting, paging and bulk actions stay Moodle's. React owns one element it creates (the slot at the
 * top of the report) and a handful of CSS classes and data attributes on Moodle's nodes, all removed again on unmount.
 * Without this script the report is exactly Moodle's, restyled by theme CSS.
 *
 *  - summary tiles: attempts, students with a grade, average, share scoring 50%+, hardest question;
 *  - one chart card: "grade distribution" and "average per question" as columns, a line or a pie;
 *  - the options form is folded behind one button (state remembered for the tab);
 *  - PNG / CSV export and a data table for every chart.
 *
 * @module theme_ntt/QuizReportDashboard
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useMemo, useState, type KeyboardEvent} from 'react';
import {createPortal} from 'react-dom';
import {readReport, type ReportData} from './quizReportData';
import {
    DEFAULT_STRINGS, buildDistribution, buildKpis, buildQuestions, makeFormatters,
    type ChartType, type Dataset, type Strings,
} from './quizReportModel';
import {DARK, LIGHT, PieChart, XYChart, type Palette} from './quizReportCharts';
import {enhanceTable} from './quizReportTable';
import {exportCsv, exportPng} from './quizReportExport';

const VIEW_KEY = 'ntt.quizReport.view';
const OPTIONS_KEY = 'ntt.quizReport.options';
const TYPES: ChartType[] = ['bar', 'line', 'pie'];

function readStored<T>(storage: 'local' | 'session', key: string): T | null {
    try {
        const raw = (storage === 'local' ? window.localStorage : window.sessionStorage).getItem(key);
        return raw ? JSON.parse(raw) as T : null;
    } catch {
        return null;
    }
}

function writeStored(storage: 'local' | 'session', key: string, value: unknown): void {
    try {
        (storage === 'local' ? window.localStorage : window.sessionStorage).setItem(key, JSON.stringify(value));
    } catch {
        // Storage can be blocked: the choice is simply not remembered.
    }
}

function useDarkMode(): boolean {
    const read = () => document.documentElement.getAttribute('data-bs-theme') === 'dark';
    const [dark, setDark] = useState(read);
    useEffect(() => {
        const observer = new MutationObserver(() => setDark(read()));
        observer.observe(document.documentElement, {attributes: true, attributeFilter: ['data-bs-theme']});
        return () => observer.disconnect();
    }, []);
    return dark;
}

function colorsFor(pal: Palette, count: number): string[] {
    return count === 3 ? pal.ramp3 : pal.ramp4;
}

const Icon = (props: {path: string; extra?: string}) => (
    <svg className="ntt-qr-icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor"
        strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d={props.path} />
        {props.extra && <path d={props.extra} />}
    </svg>
);

interface DashboardProps {
    data: ReportData;
    strings: Strings;
    form: HTMLFormElement | null;
}

function Dashboard({data, strings: s, form}: DashboardProps) {
    const dark = useDarkMode();
    const pal = dark ? DARK : LIGHT;
    const locale = document.documentElement.lang || undefined;
    const f = useMemo(() => makeFormatters(locale, data.avgDecimals), [locale, data.avgDecimals]);
    const datasets = useMemo(
        () => [buildDistribution(data, s, f), buildQuestions(data, s, f)].filter((item): item is Dataset => item !== null),
        [data, s, f],
    );
    const kpis = useMemo(() => buildKpis(data, s, f), [data, s, f]);

    const saved = useMemo(() => readStored<{ds?: string; type?: ChartType}>('local', VIEW_KEY), []);
    const [datasetId, setDatasetId] = useState<string>(saved?.ds ?? 'distribution');
    const [type, setType] = useState<ChartType>(saved?.type && TYPES.includes(saved.type) ? saved.type : 'bar');
    const [busy, setBusy] = useState(false);
    const [open, setOpen] = useState<boolean>(() => {
        if (!form) {
            return false;
        }
        const failed = Array.from(form.querySelectorAll('.invalid-feedback')).some(el => (el.textContent ?? '').trim() !== '');
        return failed || readStored<boolean>('session', OPTIONS_KEY) === true;
    });

    const dataset = datasets.find(item => item.id === datasetId) ?? datasets[0];
    const view = dataset?.views[type];

    useEffect(() => {
        writeStored('local', VIEW_KEY, {ds: dataset?.id, type});
    }, [dataset?.id, type]);

    useEffect(() => {
        if (!form) {
            return;
        }
        form.classList.toggle('ntt-qr-open', open);
        writeStored('session', OPTIONS_KEY, open);
        return () => form.classList.remove('ntt-qr-open');
    }, [form, open]);

    const labels: Record<ChartType, string> = {bar: s.type_bar, line: s.type_line, pie: s.type_pie};

    const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
        if (datasets.length < 2 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
            return;
        }
        event.preventDefault();
        const at = datasets.findIndex(item => item.id === dataset.id);
        const next = event.key === 'Home' ? 0
            : event.key === 'End' ? datasets.length - 1
                : (at + (event.key === 'ArrowRight' ? 1 : -1) + datasets.length) % datasets.length;
        setDatasetId(datasets[next].id);
        window.requestAnimationFrame(() => document.getElementById(`ntt-qr-tab-${datasets[next].id}`)?.focus());
    };

    const savePng = async() => {
        if (!view || busy) {
            return;
        }
        setBusy(true);
        try {
            await exportPng({view, quiz: data.title, locale});
        } catch (error) {
            window.console.error('[ntt-quiz-report] PNG export failed', error);
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="ntt-qr" aria-label={s.title}>
            <header className="ntt-qr-head">
                <h2 className="ntt-qr-title">{s.title}</h2>
                {form && (
                    <button type="button" className="ntt-qr-options" aria-expanded={open} aria-controls={form.id || undefined}
                        onClick={() => setOpen(value => !value)}>
                        <Icon path="M2 4.5h7M12 4.5h2M2 11.5h2M7 11.5h7"
                            extra="M10.5 3a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM5.5 10a1.5 1.5 0 100 3 1.5 1.5 0 000-3z" />
                        <span>{s.options}</span>
                        <Icon path="M4 6l4 4 4-4" />
                    </button>
                )}
            </header>

            {kpis.length > 0 && (
                <ul className="ntt-qr-kpis">
                    {kpis.map(kpi => (
                        <li key={kpi.id} className="ntt-qr-kpi">
                            <span className="ntt-qr-kpi-label">{kpi.label}</span>
                            <span className="ntt-qr-kpi-value">
                                {kpi.value}
                                {kpi.unit && <small>{kpi.unit}</small>}
                            </span>
                            {kpi.hint && <span className="ntt-qr-kpi-hint">{kpi.hint}</span>}
                        </li>
                    ))}
                </ul>
            )}

            <div className="ntt-qr-card">
                {!dataset || !view ? (
                    <p className="ntt-qr-empty">{s.empty}</p>
                ) : (
                    <>
                        <div className="ntt-qr-toolbar">
                            {datasets.length > 1 ? (
                                <div className="ntt-qr-tabs" role="tablist" aria-label={s.data_shown} onKeyDown={onTabKey}>
                                    {datasets.map(item => (
                                        <button key={item.id} type="button" role="tab" id={`ntt-qr-tab-${item.id}`}
                                            aria-selected={item.id === dataset.id} aria-controls="ntt-qr-figure"
                                            tabIndex={item.id === dataset.id ? 0 : -1} onClick={() => setDatasetId(item.id)}>
                                            {item.tab}
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <span className="ntt-qr-tabs-single">{dataset.tab}</span>
                            )}
                            <div className="ntt-qr-tools">
                                <div className="ntt-qr-seg" role="group" aria-label={s.chart_type}>
                                    {TYPES.map(item => (
                                        <button key={item} type="button" aria-pressed={item === type} onClick={() => setType(item)}>
                                            {labels[item]}
                                        </button>
                                    ))}
                                </div>
                                <button type="button" className="ntt-qr-export" title={s.export_png} aria-label={s.export_png}
                                    disabled={busy} onClick={savePng}>
                                    <Icon path="M8 2v8M4.5 7L8 10.5 11.5 7M3 13.5h10" />
                                    <span>PNG</span>
                                </button>
                                <button type="button" className="ntt-qr-export" title={s.export_csv} aria-label={s.export_csv}
                                    onClick={() => exportCsv(view, data.title)}>
                                    <Icon path="M8 2v8M4.5 7L8 10.5 11.5 7M3 13.5h10" />
                                    <span>CSV</span>
                                </button>
                            </div>
                        </div>

                        <div className="ntt-qr-figure" id="ntt-qr-figure" role="tabpanel"
                            aria-labelledby={datasets.length > 1 ? `ntt-qr-tab-${dataset.id}` : undefined}>
                            <h3 className="ntt-qr-figure-title">{view.title}</h3>
                            <p className="ntt-qr-figure-sub">{view.subtitle}</p>
                            {view.xy && <XYChart spec={view.xy} pal={pal} />}
                            {view.pie && (
                                <PieChart spec={{...view.pie, colors: colorsFor(pal, view.pie.slices.length)}} pal={pal} />
                            )}
                            {view.note && <p className="ntt-qr-note">{view.note}</p>}
                        </div>

                        <details className="ntt-qr-data">
                            <summary>{s.show_table}</summary>
                            <div className="ntt-qr-data-scroll">
                                <table>
                                    <thead>
                                        <tr>{view.table.head.map((cell, index) => <th key={index} scope="col">{cell}</th>)}</tr>
                                    </thead>
                                    <tbody>
                                        {view.table.rows.map((row, index) => (
                                            <tr key={index}>
                                                {row.map((cell, column) => column === 0
                                                    ? <th key={column} scope="row">{cell}</th>
                                                    : <td key={column}>{cell}</td>)}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </details>
                    </>
                )}
            </div>
        </section>
    );
}

interface Mounted {
    slot: HTMLElement;
    data: ReportData;
    form: HTMLFormElement | null;
}

export default function QuizReportDashboard(props: {strings?: Partial<Strings>}) {
    const strings = useMemo<Strings>(() => ({...DEFAULT_STRINGS, ...props.strings}), [props.strings]);
    const [mounted, setMounted] = useState<Mounted | null>(null);

    useEffect(() => {
        const body = document.body;
        const main = document.querySelector<HTMLElement>('[role="main"]');
        const table = document.querySelector<HTMLTableElement>('table#attempts');
        const data = body.id === 'page-mod-quiz-report' && main && table ? readReport(document) : null;
        // The page scripts add "pending" to hide the half-built report for a moment; whatever happens, remove it.
        body.classList.remove('ntt-qr-pending');
        if (!main || !table || !data) {
            return;
        }
        const form = main.querySelector<HTMLFormElement>(':scope > form.mform');
        const counter = Array.from(main.querySelectorAll(':scope > .quizattemptcounts')).find(el => !el.querySelector('p'));
        const anchor = counter ?? form ?? table.closest('#tablecontainer') ?? null;
        if (!anchor?.parentElement) {
            return;
        }
        const slot = document.createElement('div');
        slot.className = 'ntt-qr-slot';
        anchor.parentElement.insertBefore(slot, anchor);
        body.classList.add('ntt-qr-on');
        const restoreTable = enhanceTable(table, data, form);
        setMounted({slot, data, form});

        // Moodle builds the grade-distribution chart (and its data table) with its own script after the page has loaded,
        // so the bands may not exist yet: read the page again whenever that chart area changes.
        const graph = main.querySelector(':scope > .graph');
        let frame = 0;
        const refresh = () => {
            window.cancelAnimationFrame(frame);
            frame = window.requestAnimationFrame(() => {
                const next = readReport(document);
                setMounted(current => (!current || !next || JSON.stringify(current.data) === JSON.stringify(next)
                    ? current
                    : {...current, data: next}));
            });
        };
        const observer = graph ? new MutationObserver(refresh) : null;
        observer?.observe(graph as Element, {childList: true, subtree: true});
        refresh();

        return () => {
            observer?.disconnect();
            window.cancelAnimationFrame(frame);
            restoreTable();
            slot.remove();
            body.classList.remove('ntt-qr-on');
            setMounted(null);
        };
    }, []);

    return mounted ? createPortal(<Dashboard data={mounted.data} strings={strings} form={mounted.form} />, mounted.slot) : null;
}
