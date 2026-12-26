// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Quiz report dashboard: saving what is on screen for a written report.
 *
 *  - CSV: the numbers behind the chart, UTF-8 with a BOM so Excel reads Vietnamese correctly.
 *  - PNG: the same chart component, drawn off screen with the LIGHT palette (so a dark-mode user still gets a picture
 *    that prints well), wrapped with a title, the legend, a footnote and the quiz name, then rasterised at 2x.
 *    The theme font is embedded into the image, because an SVG drawn as an image cannot use the page's web fonts.
 *
 * @module theme_ntt/quizReportExport
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import type {ReactElement} from 'react';
import {createRoot} from 'react-dom/client';
import {toCsv} from './quizReportData';
import {LIGHT, PieChart, XYChart, type PieSpec, type XYSpec} from './quizReportCharts';
import type {View} from './quizReportModel';

const EXPORT_WIDTH = 820;
const PAD = 28;

function slug(text: string): string {
    const base = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0111/g, 'd').replace(/\u0110/g, 'D')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return base || 'quiz';
}

function save(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function exportCsv(view: View, quiz: string): void {
    save(new Blob([toCsv(view.csv)], {type: 'text/csv;charset=utf-8'}), `${slug(quiz)}-${view.file}.csv`);
}

const escapeXml = (text: string) => text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Draws `node` off screen and hands back the SVG it produced. React renders asynchronously, and the chart only draws once
 * it has measured its box, so this waits (at most about 1.5 seconds) until the SVG exists.
 */
async function drawOffscreen(node: ReactElement, width: number): Promise<{svg: SVGSVGElement; dispose: () => void} | null> {
    const host = document.createElement('div');
    host.className = 'ntt-qr-offscreen';
    host.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;visibility:hidden;pointer-events:none;`;
    document.body.append(host);
    const root = createRoot(host);
    root.render(node);
    const dispose = () => {
        root.unmount();
        host.remove();
    };
    const svg = await new Promise<SVGSVGElement | null>(resolve => {
        const started = performance.now();
        const look = () => {
            const found = host.querySelector('svg');
            if (found) {
                resolve(found);
            } else if (performance.now() - started > 1500) {
                resolve(null);
            } else {
                window.requestAnimationFrame(look);
            }
        };
        look();
    });
    if (!svg) {
        dispose();
        return null;
    }
    return {svg, dispose};
}

/** Splits `text` into lines no wider than `maxWidth` pixels for the given canvas font. */
function wrap(text: string, font: string, maxWidth: number): string[] {
    const context = document.createElement('canvas').getContext('2d');
    if (!context) {
        return [text];
    }
    context.font = font;
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(/\s+/)) {
        const attempt = line ? `${line} ${word}` : word;
        if (line && context.measureText(attempt).width > maxWidth) {
            lines.push(line);
            line = word;
        } else {
            line = attempt;
        }
    }
    if (line) {
        lines.push(line);
    }
    return lines;
}

async function toDataUrl(url: string): Promise<string> {
    const response = await fetch(url, {credentials: 'same-origin'});
    const blob = await response.blob();
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });
}

/** @font-face rules (as CSS text) of the page font for weights 400 and 600, with the files inlined. */
async function embeddedFontCss(family: string): Promise<string> {
    const wanted = family.split(',')[0].replace(/["']/g, '').trim();
    if (!wanted) {
        return '';
    }
    const rules: Array<{rule: CSSFontFaceRule; base: string}> = [];
    for (const sheet of Array.from(document.styleSheets)) {
        try {
            for (const rule of Array.from(sheet.cssRules)) {
                if (rule instanceof CSSFontFaceRule
                    && rule.style.getPropertyValue('font-family').replace(/["']/g, '').trim() === wanted
                    && ['400', '600'].includes(rule.style.getPropertyValue('font-weight').trim())) {
                    rules.push({rule, base: sheet.href ?? document.baseURI});
                }
            }
        } catch {
            // A style sheet from another origin cannot be read: skip it.
        }
    }
    const parts = await Promise.all(rules.map(async({rule, base}) => {
        const source = rule.style.getPropertyValue('src').match(/url\(["']?([^"')]+)["']?\)/);
        if (!source) {
            return '';
        }
        try {
            const data = await toDataUrl(new URL(source[1], base).href);
            const range = rule.style.getPropertyValue('unicode-range');
            return `@font-face{font-family:'${wanted}';font-weight:${rule.style.getPropertyValue('font-weight').trim()};`
                + `src:url(${data}) format('woff2');${range ? `unicode-range:${range};` : ''}}`;
        } catch {
            return '';
        }
    }));
    return parts.join('');
}

export interface PngRequest {
    view: View;
    quiz: string;
    locale?: string;
}

export async function exportPng(request: PngRequest): Promise<void> {
    const {view, quiz} = request;
    const pal = LIGHT;
    const probe = document.querySelector('.ntt-qr');
    const family = (probe ? getComputedStyle(probe).fontFamily : 'system-ui, sans-serif').replace(/"/g, "'");
    const bodyWidth = EXPORT_WIDTH - PAD * 2;

    let chart: {svg: SVGSVGElement; dispose: () => void} | null;
    let legend = '';
    let legendHeight = 0;
    let chartWidth = bodyWidth;
    if (view.xy) {
        chart = await drawOffscreen(<XYChart spec={view.xy as XYSpec} pal={pal} height={340} />, bodyWidth);
    } else if (view.pie) {
        const spec: PieSpec = {...view.pie, colors: colorsFor(view.pie.slices.length)};
        chart = await drawOffscreen(<PieChart spec={spec} pal={pal} />, bodyWidth);
        chartWidth = Number(chart?.svg.getAttribute('width')) || 280;
        const rowHeight = 44;
        const x = chartWidth + 36;
        legend = spec.slices.map((slice, index) => {
            const y = index * rowHeight + 8;
            return `<rect x="${x}" y="${y + 3}" width="14" height="14" rx="3" fill="${spec.colors[index]}"/>`
                + `<text x="${x + 24}" y="${y + 15}" font-size="14" font-weight="600" fill="${pal.ink}">`
                + `${escapeXml(slice.name)}</text>`
                + `<text x="${x + 24}" y="${y + 33}" font-size="12" fill="${pal.muted}">${escapeXml(slice.range)}</text>`
                + `<text x="${bodyWidth}" y="${y + 15}" font-size="14" font-weight="600" text-anchor="end" fill="${pal.ink}">`
                + `${slice.value}</text>`
                + `<text x="${bodyWidth}" y="${y + 33}" font-size="12" text-anchor="end" fill="${pal.muted}">`
                + `${slice.percent}%</text>`;
        }).join('');
        legendHeight = spec.slices.length * rowHeight + 16;
    } else {
        return;
    }
    if (!chart) {
        return;
    }

    const titleFont = `600 20px ${family}`;
    const titleLines = wrap(view.title, titleFont, bodyWidth);
    const subLines = wrap(view.subtitle, `400 13px ${family}`, bodyWidth);
    const noteLines = view.note ? wrap(view.note, `400 12px ${family}`, bodyWidth) : [];
    const chartSvg = chart.svg;
    const chartHeight = Number(chartSvg.getAttribute('height')) || 300;
    const inner = new XMLSerializer().serializeToString(chartSvg)
        .replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
    const chartFontSize = Number.parseFloat(chartSvg.style.fontSize) || 12;
    chart.dispose();

    let y = PAD + 20;
    const head: string[] = [];
    for (const line of titleLines) {
        head.push(`<text x="${PAD}" y="${y}" font-size="20" font-weight="600" fill="${pal.ink}">${escapeXml(line)}</text>`);
        y += 26;
    }
    y -= 6;
    for (const line of subLines) {
        y += 18;
        head.push(`<text x="${PAD}" y="${y}" font-size="13" fill="${pal.muted}">${escapeXml(line)}</text>`);
    }
    y += 18;
    const chartTop = y;
    const bodyHeight = Math.max(chartHeight, legendHeight);
    y += bodyHeight + 14;
    const foot: string[] = [];
    for (const line of noteLines) {
        foot.push(`<text x="${PAD}" y="${y}" font-size="12" font-style="italic" fill="${pal.muted}">${escapeXml(line)}</text>`);
        y += 17;
    }
    const stamp = new Date().toLocaleDateString(request.locale || undefined);
    foot.push(`<line x1="${PAD}" x2="${EXPORT_WIDTH - PAD}" y1="${y}" y2="${y}" stroke="${pal.grid}"/>`);
    y += 20;
    foot.push(`<text x="${PAD}" y="${y}" font-size="12" fill="${pal.muted}">${escapeXml(quiz)}</text>`);
    foot.push(`<text x="${EXPORT_WIDTH - PAD}" y="${y}" font-size="12" text-anchor="end" fill="${pal.muted}">`
        + `${escapeXml(stamp)}</text>`);
    const total = y + PAD - 8;

    const fonts = await embeddedFontCss(family).catch(() => '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${EXPORT_WIDTH}" height="${total}" `
        + `viewBox="0 0 ${EXPORT_WIDTH} ${total}" font-family="${family}">`
        + (fonts ? `<defs><style>${fonts}</style></defs>` : '')
        + `<rect width="100%" height="100%" fill="${pal.surface}"/>`
        + head.join('')
        + `<g transform="translate(${PAD} ${chartTop})" font-size="${chartFontSize}">${inner}</g>`
        + (legend ? `<g transform="translate(${PAD} ${chartTop})">${legend}</g>` : '')
        + foot.join('')
        + '</svg>';

    const url = URL.createObjectURL(new Blob([svg], {type: 'image/svg+xml;charset=utf-8'}));
    try {
        const image = new Image();
        await new Promise<void>((resolve, reject) => {
            image.onload = () => resolve();
            image.onerror = () => reject(new Error('Could not draw the chart image'));
            image.src = url;
        });
        // Embedded fonts are decoded lazily: give the first draw a moment, then draw for real.
        await image.decode().catch(() => undefined);
        const scale = 2;
        const canvas = document.createElement('canvas');
        canvas.width = EXPORT_WIDTH * scale;
        canvas.height = total * scale;
        const context = canvas.getContext('2d');
        if (!context) {
            return;
        }
        context.scale(scale, scale);
        context.drawImage(image, 0, 0, EXPORT_WIDTH, total);
        await new Promise(resolve => window.setTimeout(resolve, 60));
        context.clearRect(0, 0, EXPORT_WIDTH, total);
        context.drawImage(image, 0, 0, EXPORT_WIDTH, total);
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
        if (blob) {
            save(blob, `${slug(quiz)}-${view.file}.png`);
        }
    } finally {
        URL.revokeObjectURL(url);
    }
}

function colorsFor(count: number): string[] {
    return count === 3 ? LIGHT.ramp3 : LIGHT.ramp4;
}
