// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Small SVG charts for the quiz report dashboard: column, line and pie.
 *
 * No chart library: every mark is a plain SVG element, so the picture can also be saved as a PNG without a canvas copy.
 * The colours are the validated NTT blue ramp (see the palettes below); they are plain hex values, not CSS variables,
 * so the exported image looks the same as the screen.
 *
 * Interaction: pointer hover or touch shows a tooltip; the arrow keys, Home and End do the same from the keyboard;
 * the same numbers are always available as a table (the dashboard's "Show data table").
 *
 * @module theme_ntt/quizReportCharts
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {
    useId, useLayoutEffect, useRef, useState,
    type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject,
} from 'react';

export interface Palette {
    /** Columns and lines. */
    series: string;
    /** Four ordered tiers, best first. */
    ramp4: string[];
    /** Three ordered classes, first first. */
    ramp3: string[];
    ink: string;
    muted: string;
    grid: string;
    axis: string;
    /** The colour of the card the chart sits on: rings around markers and gaps between pie slices. */
    surface: string;
    hover: string;
}

// Both ramps were checked with the dataviz palette validator (ordinal mode): one hue, steps clearly apart, and the
// faintest step still at least 2:1 against its surface. The blues are the theme's own $mds-color-blue scale.
export const LIGHT: Palette = {
    series: '#004b87',
    ramp4: ['#004b87', '#3d7fb9', '#6fa4d3', '#8fb8de'],
    ramp3: ['#004b87', '#3d7fb9', '#8fb8de'],
    ink: '#1b2a41',
    muted: '#5b6b82',
    grid: '#e3ebf5',
    axis: '#aab6c6',
    surface: '#ffffff',
    hover: '#eef3f9',
};

export const DARK: Palette = {
    series: '#6fa4d3',
    ramp4: ['#cfe2f4', '#a0c4e6', '#6fa4d3', '#3d7fb9'],
    ramp3: ['#cfe2f4', '#7ab0dc', '#3d7fb9'],
    ink: '#d8d8d8',
    muted: '#a3abb5',
    grid: '#343a40',
    axis: '#555d66',
    surface: '#212529',
    hover: '#2b3036',
};

export interface XYPoint {
    title: string;
    value: number;
    lines: string[];
}

export interface XYTick {
    pos: number;
    label: string;
    /** 0-based position used to thin the labels out: a label shows when `index % stride === 0`. */
    index: number;
}

export interface XYSpec {
    kind: 'bar' | 'line';
    points: XYPoint[];
    ticks: XYTick[];
    xTitle: string;
    yTicks: number[];
    yFormat: (value: number) => string;
    /** A dashed reference line: vertical at `pos` (in band units) or horizontal at `pos` (in y units). */
    ref?: {axis: 'x' | 'y'; pos: number; label: string};
    /** Direct labels on selected points (the maximum, the extremes), never one on every point. */
    marks?: Array<{index: number; label: string}>;
    ariaLabel: string;
}

export interface Slice {
    id: string;
    name: string;
    range: string;
    value: number;
    percent: number;
    /** What the value counts, for the tooltip: "Students: 3". */
    detail: string;
}

export interface PieSpec {
    slices: Slice[];
    colors: string[];
    ariaLabel: string;
    note?: string;
}

const STRIDES = [1, 2, 4, 5, 10, 20, 25, 50];

function luminance(hex: string): number {
    const value = Number.parseInt(hex.slice(1), 16);
    const [r, g, b] = [value >> 16, (value >> 8) & 255, value & 255].map(channel => {
        const c = channel / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** White or near-black, whichever reads better on `background`. */
export function readableOn(background: string): string {
    const bg = luminance(background);
    const contrast = (other: number) => (Math.max(bg, other) + 0.05) / (Math.min(bg, other) + 0.05);
    return contrast(luminance('#ffffff')) >= contrast(luminance('#0b1626')) ? '#ffffff' : '#0b1626';
}

function useWidth(): [RefObject<HTMLDivElement | null>, number] {
    const ref = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);
    useLayoutEffect(() => {
        const element = ref.current;
        if (!element) {
            return;
        }
        const update = () => setWidth(Math.round(element.getBoundingClientRect().width));
        update();
        const observer = new ResizeObserver(update);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);
    return [ref, width];
}

function Tip(props: {x: number; y: number; width: number; below?: boolean; title: string; lines: string[]}) {
    const half = 96;
    const left = Math.max(half, Math.min(props.width - half, props.x));
    return (
        <div className={`ntt-qr-tip${props.below ? ' is-below' : ''}`} style={{left, top: props.y}} aria-hidden="true">
            <strong>{props.title}</strong>
            {props.lines.map((line, index) => <span key={index}>{line}</span>)}
        </div>
    );
}

const MARGIN = {top: 28, right: 16, bottom: 50, left: 46};
const FONT_SIZE = 12;

export function XYChart(props: {spec: XYSpec; pal: Palette; height?: number}) {
    const {spec, pal} = props;
    const [wrapper, width] = useWidth();
    const svg = useRef<SVGSVGElement>(null);
    const [active, setActive] = useState<number | null>(null);
    const [announce, setAnnounce] = useState('');
    const liveId = useId();

    const count = spec.points.length;
    const height = props.height ?? Math.max(240, Math.min(340, Math.round(width * 0.42)));
    const plotW = Math.max(10, width - MARGIN.left - MARGIN.right);
    const plotH = height - MARGIN.top - MARGIN.bottom;
    const band = count ? plotW / count : plotW;
    const yMax = spec.yTicks[spec.yTicks.length - 1] || 1;
    const yAt = (value: number) => MARGIN.top + plotH - (Math.max(0, value) / yMax) * plotH;
    const xMid = (index: number) => MARGIN.left + (index + 0.5) * band;
    // Thin bars when there are many, chunkier ones when there are few (5 bars on a wide plot would look like sticks).
    const thickness = Math.max(2, Math.min(band - 2, Math.max(26, Math.min(56, band * 0.4))));

    // Thin the x labels out so that two neighbours are never closer than ~38px.
    const stride = STRIDES.find(candidate => candidate * band >= 38) ?? STRIDES[STRIDES.length - 1];

    const select = (index: number | null, announceIt = false) => {
        setActive(index);
        setAnnounce(announceIt && index !== null
            ? `${spec.points[index].title}. ${spec.points[index].lines.join('. ')}`
            : '');
    };

    const pointerIndex = (event: ReactPointerEvent<SVGRectElement>): number => {
        const box = svg.current?.getBoundingClientRect();
        const x = event.clientX - (box?.left ?? 0) - MARGIN.left;
        return Math.max(0, Math.min(count - 1, Math.floor(x / band)));
    };

    const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (!count) {
            return;
        }
        const last = count - 1;
        const current = active ?? -1;
        let next: number | null = null;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
            next = Math.min(last, current + 1);
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
            next = Math.max(0, current < 0 ? 0 : current - 1);
        } else if (event.key === 'Home') {
            next = 0;
        } else if (event.key === 'End') {
            next = last;
        } else if (event.key === 'Escape') {
            select(null);
            return;
        }
        if (next !== null) {
            event.preventDefault();
            select(next, true);
        }
    };

    const isLine = spec.kind === 'line';
    const line = spec.points.map((point, index) => `${xMid(index).toFixed(1)},${yAt(point.value).toFixed(1)}`);
    const baseline = MARGIN.top + plotH;
    const showMarkers = count <= 30;
    const tipPoint = active !== null ? spec.points[active] : null;

    const refAt = spec.ref
        ? (spec.ref.axis === 'x' ? MARGIN.left + spec.ref.pos * band : yAt(spec.ref.pos))
        : null;

    // Where the labels go. Widths are estimated (no text measuring) and a label is only put where it does not run into a bar
    // or the line; the reference label tries the free side or stretch of the plot, then the margin above the plot, and a
    // mark label that has no free place is left out (the tooltip and the data table still carry its value).
    const plotRight = MARGIN.left + plotW;
    const textW = (text: string) => text.length * FONT_SIZE * 0.6 + 4;
    /** The highest point (smallest y) of the bars or the line between two x positions; Infinity where there is none. */
    const topOfData = (x0: number, x1: number): number => {
        let top = Infinity;
        spec.points.forEach((point, index) => {
            const x = xMid(index);
            const y = yAt(point.value);
            if (isLine) {
                if (x >= x0 && x <= x1) {
                    top = Math.min(top, y);
                }
                const next = spec.points[index + 1];
                if (next) {
                    const nextX = xMid(index + 1);
                    for (const edge of [x0, x1]) {
                        if (edge > x && edge < nextX) {
                            top = Math.min(top, y + (yAt(next.value) - y) * ((edge - x) / (nextX - x)));
                        }
                    }
                }
            } else if (point.value > 0 && x + thickness / 2 >= x0 && x - thickness / 2 <= x1) {
                top = Math.min(top, y);
            }
        });
        return top;
    };
    type Placed = {x: number; y: number; anchor: 'start' | 'middle' | 'end'; x0: number; x1: number};
    const refLabel = ((): Placed | null => {
        if (!spec.ref || refAt === null) {
            return null;
        }
        const w = textW(spec.ref.label);
        const free = (x0: number, x1: number, y: number) => x0 >= MARGIN.left && x1 <= plotRight && topOfData(x0, x1) >= y + 4;
        if (spec.ref.axis === 'x') {
            const y = MARGIN.top + 4;
            const beside: Placed[] = [
                {x: refAt + 6, y, anchor: 'start', x0: refAt + 6, x1: refAt + 6 + w},
                {x: refAt - 6, y, anchor: 'end', x0: refAt - 6 - w, x1: refAt - 6},
            ];
            const found = beside.find(place => free(place.x0, place.x1, y));
            if (found) {
                return found;
            }
            const x = Math.max(MARGIN.left + w / 2, Math.min(plotRight - w / 2, refAt));
            return {x, y: MARGIN.top - 10, anchor: 'middle', x0: x - w / 2, x1: x + w / 2};
        }
        const y = refAt - 6;
        for (let x1 = plotRight - 2; x1 - w >= MARGIN.left; x1 -= 10) {
            if (free(x1 - w, x1, y)) {
                return {x: x1, y, anchor: 'end', x0: x1 - w, x1};
            }
        }
        return {x: plotRight - 2, y: MARGIN.top - 10, anchor: 'end', x0: plotRight - 2 - w, x1: plotRight - 2};
    })();
    const markLabels = (spec.marks ?? []).flatMap(mark => {
        const point = spec.points[mark.index];
        if (!point) {
            return [];
        }
        const w = textW(mark.label);
        const x = Math.max(w / 2 + 4, Math.min(width - w / 2 - 4, xMid(mark.index)));
        const y = yAt(point.value) - (isLine ? 12 : 7);
        const clash = refLabel !== null && x + w / 2 >= refLabel.x0 && x - w / 2 <= refLabel.x1
            && y + 3 >= refLabel.y - 12 && y - 12 <= refLabel.y + 3;
        return clash || topOfData(x - w / 2, x + w / 2) < y + 4 ? [] : [{label: mark.label, index: mark.index, x, y}];
    });

    return (
        <div
            ref={wrapper}
            className="ntt-qr-plot"
            role="group"
            tabIndex={0}
            aria-label={spec.ariaLabel}
            aria-describedby={liveId}
            onKeyDown={onKeyDown}
            onBlur={() => select(null)}
        >
            <span id={liveId} className="visually-hidden" aria-live="polite">{announce}</span>
            {width > 0 && (
                <svg
                    ref={svg}
                    width={width}
                    height={height}
                    viewBox={`0 0 ${width} ${height}`}
                    aria-hidden="true"
                    focusable="false"
                    style={{display: 'block', fontFamily: 'inherit', fontSize: FONT_SIZE}}
                >
                    {spec.yTicks.map(tick => (
                        <g key={tick}>
                            <line x1={MARGIN.left} x2={MARGIN.left + plotW} y1={yAt(tick)} y2={yAt(tick)}
                                stroke={pal.grid} strokeWidth={1} />
                            <text x={MARGIN.left - 8} y={yAt(tick)} dy="0.34em" textAnchor="end" fill={pal.muted}>
                                {spec.yFormat(tick)}
                            </text>
                        </g>
                    ))}

                    {active !== null && !isLine && (
                        <rect x={MARGIN.left + active * band} y={MARGIN.top} width={band} height={plotH} fill={pal.hover} />
                    )}

                    {!isLine && spec.points.map((point, index) => {
                        if (!(point.value > 0)) {
                            return null;
                        }
                        const barH = Math.max(2, (point.value / yMax) * plotH);
                        const x = xMid(index) - thickness / 2;
                        const y = baseline - barH;
                        const r = Math.min(4, thickness / 2, barH);
                        return (
                            <path key={index} fill={pal.series}
                                d={`M${x},${baseline}V${y + r}Q${x},${y} ${x + r},${y}H${x + thickness - r}`
                                    + `Q${x + thickness},${y} ${x + thickness},${y + r}V${baseline}Z`} />
                        );
                    })}

                    {isLine && count > 0 && (
                        <>
                            <path fill={pal.series} fillOpacity={0.1}
                                d={`M${line.join('L')}L${xMid(count - 1).toFixed(1)},${baseline}`
                                    + `L${xMid(0).toFixed(1)},${baseline}Z`} />
                            <path d={`M${line.join('L')}`} fill="none" stroke={pal.series} strokeWidth={2}
                                strokeLinejoin="round" strokeLinecap="round" />
                        </>
                    )}

                    <line x1={MARGIN.left} x2={MARGIN.left + plotW} y1={baseline} y2={baseline} stroke={pal.axis} strokeWidth={1} />

                    {spec.ticks.filter(tick => tick.index % stride === 0).map(tick => (
                        <g key={tick.index}>
                            <line x1={MARGIN.left + tick.pos * band} x2={MARGIN.left + tick.pos * band}
                                y1={baseline} y2={baseline + 4} stroke={pal.axis} strokeWidth={1} />
                            <text x={MARGIN.left + tick.pos * band} y={baseline + 19} textAnchor="middle" fill={pal.muted}>
                                {tick.label}
                            </text>
                        </g>
                    ))}
                    <text x={MARGIN.left + plotW / 2} y={height - 8} textAnchor="middle" fill={pal.muted}>{spec.xTitle}</text>

                    {spec.ref && refAt !== null && (
                        <g>
                            {spec.ref.axis === 'x' ? (
                                <line x1={refAt} x2={refAt} y1={MARGIN.top - 4} y2={baseline} stroke={pal.muted}
                                    strokeWidth={1.5} strokeDasharray="5 4" />
                            ) : (
                                <line x1={MARGIN.left} x2={plotRight} y1={refAt} y2={refAt} stroke={pal.muted}
                                    strokeWidth={1.5} strokeDasharray="5 4" />
                            )}
                            {refLabel && (
                                <text x={refLabel.x} y={refLabel.y} textAnchor={refLabel.anchor}
                                    fill={pal.ink} stroke={pal.surface} strokeWidth={3} paintOrder="stroke">
                                    {spec.ref.label}
                                </text>
                            )}
                        </g>
                    )}

                    {active !== null && isLine && (
                        <line x1={xMid(active)} x2={xMid(active)} y1={MARGIN.top} y2={baseline} stroke={pal.axis} strokeWidth={1} />
                    )}

                    {isLine && spec.points.map((point, index) => {
                        const shown = showMarkers || index === active || spec.marks?.some(mark => mark.index === index);
                        return shown ? (
                            <circle key={index} cx={xMid(index)} cy={yAt(point.value)} r={index === active ? 5.5 : 4}
                                fill={pal.series} stroke={pal.surface} strokeWidth={2} />
                        ) : null;
                    })}

                    {markLabels.map(mark => (
                        <text key={mark.index} x={mark.x} y={mark.y} textAnchor="middle" fill={pal.ink}
                            stroke={pal.surface} strokeWidth={3} paintOrder="stroke" fontWeight={600}>
                            {mark.label}
                        </text>
                    ))}

                    <rect x={MARGIN.left} y={MARGIN.top} width={plotW} height={plotH} fill="transparent"
                        style={{cursor: 'default', touchAction: 'pan-y'}}
                        onPointerMove={event => select(pointerIndex(event))}
                        onPointerDown={event => select(pointerIndex(event))}
                        onPointerLeave={event => {
                            if (event.pointerType === 'mouse') {
                                select(null);
                            }
                        }} />
                </svg>
            )}
            {tipPoint && active !== null && (
                <Tip x={xMid(active)} y={Math.max(0, yAt(tipPoint.value))} width={width}
                    below={yAt(tipPoint.value) < MARGIN.top + 70} title={tipPoint.title} lines={tipPoint.lines} />
            )}
        </div>
    );
}

function arc(cx: number, cy: number, r: number, from: number, to: number): string {
    const x0 = cx + r * Math.cos(from);
    const y0 = cy + r * Math.sin(from);
    const x1 = cx + r * Math.cos(to);
    const y1 = cy + r * Math.sin(to);
    const large = to - from > Math.PI ? 1 : 0;
    return `M${cx},${cy}L${x0.toFixed(2)},${y0.toFixed(2)}A${r},${r} 0 ${large} 1 ${x1.toFixed(2)},${y1.toFixed(2)}Z`;
}

export function PieChart(props: {spec: PieSpec; pal: Palette}) {
    const {spec, pal} = props;
    const [wrapper, width] = useWidth();
    const [active, setActive] = useState<number | null>(null);
    const [announce, setAnnounce] = useState('');
    const liveId = useId();

    const stacked = width > 0 && width < 520;
    const size = Math.max(160, Math.min(stacked ? width - 16 : 280, 280));
    const radius = size / 2 - 8;
    const center = size / 2;
    const total = spec.slices.reduce((sum, slice) => sum + slice.value, 0);
    const drawn = spec.slices.map((slice, index) => ({slice, index})).filter(item => item.slice.value > 0);

    let angle = -Math.PI / 2;
    const geometry = new Map<number, {from: number; to: number; mid: number}>();
    for (const {slice, index} of drawn) {
        const sweep = (slice.value / total) * Math.PI * 2;
        geometry.set(index, {from: angle, to: angle + sweep, mid: angle + sweep / 2});
        angle += sweep;
    }

    const select = (index: number | null, announceIt = false) => {
        setActive(index);
        setAnnounce(announceIt && index !== null
            ? `${spec.slices[index].name}. ${spec.slices[index].detail}`
            : '');
    };

    const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (!drawn.length) {
            return;
        }
        const order = drawn.map(item => item.index);
        const at = active === null ? -1 : order.indexOf(active);
        let next: number | null = null;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
            next = order[Math.min(order.length - 1, at + 1)];
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
            next = order[Math.max(0, at < 0 ? 0 : at - 1)];
        } else if (event.key === 'Home') {
            next = order[0];
        } else if (event.key === 'End') {
            next = order[order.length - 1];
        } else if (event.key === 'Escape') {
            select(null);
            return;
        }
        if (next !== null) {
            event.preventDefault();
            select(next, true);
        }
    };

    const activeSlice = active !== null ? spec.slices[active] : null;
    const activeGeometry = active !== null ? geometry.get(active) : undefined;

    return (
        <div
            ref={wrapper}
            className={`ntt-qr-pie${stacked ? ' is-stacked' : ''}`}
            role="group"
            tabIndex={0}
            aria-label={spec.ariaLabel}
            aria-describedby={liveId}
            onKeyDown={onKeyDown}
            onBlur={() => select(null)}
        >
            <span id={liveId} className="visually-hidden" aria-live="polite">{announce}</span>
            {width > 0 && (
                <div className="ntt-qr-pie-plot" style={{width: size, height: size}}>
                    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" focusable="false"
                        style={{display: 'block', fontFamily: 'inherit', fontSize: 13, overflow: 'visible'}}>
                        {drawn.length === 1 && (
                            <circle cx={center} cy={center} r={radius} fill={spec.colors[drawn[0].index]}
                                onPointerEnter={() => select(drawn[0].index)} onPointerLeave={() => select(null)} />
                        )}
                        {drawn.length > 1 && drawn.map(({slice, index}) => {
                            const g = geometry.get(index)!;
                            const lift = index === active ? 5 : 0;
                            return (
                                <path key={slice.id} d={arc(center, center, radius, g.from, g.to)} fill={spec.colors[index]}
                                    stroke={pal.surface} strokeWidth={2} strokeLinejoin="round"
                                    transform={`translate(${(Math.cos(g.mid) * lift).toFixed(2)} `
                                        + `${(Math.sin(g.mid) * lift).toFixed(2)})`}
                                    onPointerEnter={() => select(index)} onPointerMove={() => select(index)}
                                    onPointerDown={() => select(index)}
                                    onPointerLeave={event => {
                                        if (event.pointerType === 'mouse') {
                                            select(null);
                                        }
                                    }} />
                            );
                        })}
                        {drawn.map(({slice, index}) => {
                            const g = geometry.get(index)!;
                            if (slice.percent < 7) {
                                return null;
                            }
                            const spot = drawn.length === 1 ? 0 : radius * 0.62;
                            return (
                                <text key={slice.id} x={center + Math.cos(g.mid) * spot} y={center + Math.sin(g.mid) * spot}
                                    textAnchor="middle" dominantBaseline="central" fontWeight={600}
                                    fill={readableOn(spec.colors[index])} pointerEvents="none">
                                    {slice.percent}%
                                </text>
                            );
                        })}
                    </svg>
                    {activeSlice && activeGeometry && (
                        <Tip x={center + Math.cos(activeGeometry.mid) * radius * 0.7}
                            y={center + Math.sin(activeGeometry.mid) * radius * 0.7}
                            width={size} title={activeSlice.name}
                            lines={[activeSlice.range, activeSlice.detail]} />
                    )}
                </div>
            )}
            <ul className="ntt-qr-legend">
                {spec.slices.map((slice, index) => (
                    <li key={slice.id} className={index === active ? 'is-active' : undefined}
                        onPointerEnter={() => slice.value > 0 && select(index)} onPointerLeave={() => select(null)}>
                        <span className="ntt-qr-swatch" style={{backgroundColor: spec.colors[index]}} aria-hidden="true" />
                        <span className="ntt-qr-legend-name">
                            {slice.name}
                            <small>{slice.range}</small>
                        </span>
                        <span className="ntt-qr-legend-value">
                            <strong>{slice.value}</strong>
                            <small>{slice.percent}%</small>
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}
