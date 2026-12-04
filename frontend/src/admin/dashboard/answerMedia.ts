/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Answers tab: the question types the SurveyJS Dashboard has no chart for.
 * A photo (`file`), a GPX track (`gpx`) and a voice note (`microphone`) are
 * shown as a list per answer with a link, an image preview, a player or a track
 * map (Leaflet, the same renderer as the GPX question). Each is registered through `VisualizationManager.registerVisualizer`.
 *
 * The rows carry each file's signed link (`/api/plugins/<id>/files?...`, the
 * host BFF path), added by the backend with the other file answers.
 */

import { renderGpxMap } from '../../custom-questions/gpxMap';
import type { IGpxTrack } from '../../custom-questions/gpx';

export type TAnswerRow = Record<string, unknown>;

export interface IMediaFile {
    name: string;
    /** Null when the answer holds no usable link (only same-origin plugin file links are accepted). */
    href: string | null;
    mimeType: string;
}

export interface ITrackPoint {
    lat: number;
    lon: number;
}

export interface IMediaItem {
    label: string;
    date: string | null;
    files: IMediaFile[];
    durationMs: number | null;
    distanceMeters: number | null;
    pointCount: number | null;
    track: ITrackPoint[];
}

export const MEDIA_QUESTION_TYPES = ['file', 'gpx', 'microphone'] as const;

const FILE_LINK = /^\/api\/plugins\/[A-Za-z0-9_.-]+\/files\?/;

/**
 * An answer is participant input, so a link is used only when it is the
 * relative file path the backend signs; anything else (`javascript:`, other
 * hosts) is dropped.
 */
export function safeFileUrl(value: unknown): string | null {
    return typeof value === 'string' && FILE_LINK.test(value) ? value : null;
}

function parsePointer(content: unknown): Record<string, unknown> | null {
    if (typeof content !== 'string' || !content.startsWith('{')) return null;
    try {
        const parsed: unknown = JSON.parse(content);
        return parsed !== null && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
        return null;
    }
}

function text(value: unknown): string {
    return typeof value === 'string' ? value : '';
}

function numberOrNull(value: unknown): number | null {
    const n = typeof value === 'number' ? value : Number.NaN;
    return Number.isFinite(n) ? n : null;
}

/**
 * One file of an answer: a SurveyJS file entry `{name, type, content}` (content is
 * the JSON pointer `{key, url, filename, mimeType}`, or a plain link from older
 * answers) or a gpx / microphone value `{url, filename, mimeType}`.
 */
function toFile(entry: Record<string, unknown>): IMediaFile | null {
    const pointer = parsePointer(entry.content);
    const link = pointer?.url ?? (typeof entry.content === 'string' ? entry.content : entry.url);
    const name = text(entry.name) || text(entry.filename) || text(pointer?.filename);
    const href = safeFileUrl(link);
    if (name === '' && href === null) return null;
    return { name: name || 'File', href, mimeType: text(entry.type) || text(entry.mimeType) || text(pointer?.mimeType) };
}

function toTrack(value: unknown): ITrackPoint[] {
    if (!Array.isArray(value)) return [];
    const points: ITrackPoint[] = [];
    for (const raw of value) {
        const point = raw as Record<string, unknown> | null;
        const lat = numberOrNull(point?.lat);
        const lon = numberOrNull(point?.lon);
        if (lat !== null && lon !== null) points.push({ lat, lon });
    }
    return points;
}

function rowLabel(row: TAnswerRow, index: number): string {
    if (row.record_id !== undefined && row.record_id !== null) return `Record ${String(row.record_id)}`;
    if (typeof row.response_id === 'string' && row.response_id !== '') return `Response ${row.response_id}`;
    return `Answer ${index + 1}`;
}

/** The answers to one question as list items; rows without an answer are skipped. */
export function buildMediaItems(questionName: string, rows: TAnswerRow[]): IMediaItem[] {
    const items: IMediaItem[] = [];
    rows.forEach((row, index) => {
        const value = row[questionName];
        const entries = (Array.isArray(value) ? value : [value]).filter(
            (entry): entry is Record<string, unknown> => entry !== null && typeof entry === 'object',
        );
        const first = entries[0];
        const files = entries.map(toFile).filter((file): file is IMediaFile => file !== null);
        if (first === undefined || files.length === 0) return;
        const track = toTrack(first.sampledPoints);
        items.push({
            label: rowLabel(row, index),
            date: typeof row.date === 'string' && row.date !== '' ? row.date : null,
            files,
            durationMs: numberOrNull(first.durationMs),
            distanceMeters: numberOrNull(first.distanceMeters),
            pointCount: numberOrNull(first.pointCount) ?? (track.length > 0 ? track.length : null),
            track,
        });
    });
    return items;
}

export function isImageFile(file: IMediaFile): boolean {
    return file.mimeType.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(file.name);
}

export function isAudioFile(file: IMediaFile): boolean {
    return file.mimeType.startsWith('audio/') || /\.(webm|m4a|mp3|ogg|oga|wav|aac)$/i.test(file.name);
}

export function formatDuration(ms: number): string {
    const seconds = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function formatDistance(meters: number): string {
    return meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${Math.round(meters)} m`;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A track map costs Leaflet, a tile load and a map instance, so only the first answers get one. */
export const MAX_TRACK_MAPS = 10;

export type TRenderMap = (mapEl: HTMLElement, track: IGpxTrack) => Promise<void>;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, style?: string): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (style) node.style.cssText = style;
    return node;
}

function fileLink(file: IMediaFile): HTMLElement {
    if (file.href === null) return element('span', file.name);
    const link = element('a', file.name);
    link.href = file.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
}

// Tabler's "file" icon, drawn inline because this list is plain DOM.
function fileIcon(): SVGSVGElement {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '24');
    svg.setAttribute('height', '24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.flex = 'none';
    for (const d of ['M14 3v4a1 1 0 0 0 1 1h4', 'M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2z']) {
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', d);
        svg.appendChild(path);
    }
    return svg;
}

function renderFile(file: IMediaFile): HTMLElement {
    const row = element('div', undefined, 'display:flex;gap:8px;align-items:center;flex-wrap:wrap');
    if (file.href !== null && isImageFile(file)) {
        // The name link beside it is the keyboard stop; the preview is for the pointer.
        const preview = element('a');
        preview.href = file.href;
        preview.target = '_blank';
        preview.rel = 'noopener noreferrer';
        preview.tabIndex = -1;
        const img = element('img', undefined, 'display:block;width:160px;height:120px;object-fit:cover;border-radius:4px;border:1px solid rgba(128,128,128,0.35)');
        img.src = file.href;
        img.alt = file.name;
        img.loading = 'lazy';
        preview.appendChild(img);
        row.appendChild(preview);
    } else if (!isAudioFile(file)) {
        row.appendChild(fileIcon());
    }
    row.appendChild(fileLink(file));
    return row;
}

function renderTrackMap(track: IGpxTrack, renderMap: TRenderMap): HTMLElement {
    const label = `Map of the GPX track${track.distanceMeters > 0 ? `, ${formatDistance(track.distanceMeters)}` : ''}`;
    // `isolation` keeps Leaflet's panes (z-index up to 1000) below the admin header while scrolling.
    const mapEl = element('div', undefined, 'width:min(100%,360px);height:180px;border-radius:4px;isolation:isolate;overflow:hidden');
    mapEl.setAttribute('role', 'region');
    mapEl.setAttribute('aria-label', label);
    const draw = (): void => void renderMap(mapEl, track);
    // Drawn once it scrolls into view, so it has its size and off-screen answers cost nothing.
    if (typeof IntersectionObserver === 'undefined') {
        draw();
        return mapEl;
    }
    const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
            observer.disconnect();
            draw();
        }
    });
    observer.observe(mapEl);
    return mapEl;
}

function renderItem(item: IMediaItem, withMap: boolean, renderMap: TRenderMap): HTMLElement {
    const li = element('li', undefined, 'padding:8px 0;border-bottom:1px solid rgba(128,128,128,0.25)');
    const body = element('div', undefined, 'display:flex;flex-direction:column;gap:6px;min-width:0');
    const head = element('div');
    head.appendChild(element('strong', item.label));
    if (item.date !== null) head.appendChild(element('span', ` · ${item.date}`, 'opacity:0.7'));
    body.appendChild(head);

    for (const file of item.files) {
        body.appendChild(renderFile(file));
        if (file.href !== null && isAudioFile(file)) {
            const audio = element('audio', undefined, 'max-width:100%');
            audio.controls = true;
            audio.preload = 'none';
            audio.src = file.href;
            audio.setAttribute('aria-label', `Recording ${item.label}`);
            body.appendChild(audio);
        }
    }

    const facts: string[] = [];
    if (item.durationMs !== null) facts.push(`Duration ${formatDuration(item.durationMs)}`);
    if (item.pointCount !== null) facts.push(`${item.pointCount} points`);
    if (item.distanceMeters !== null) facts.push(formatDistance(item.distanceMeters));
    if (facts.length > 0) body.appendChild(element('span', facts.join(' · '), 'opacity:0.8'));

    if (withMap && item.track.length > 0) {
        body.appendChild(
            renderTrackMap({ sampledPoints: item.track, distanceMeters: item.distanceMeters ?? 0, pointCount: item.pointCount ?? item.track.length }, renderMap),
        );
    }
    li.appendChild(body);
    return li;
}

export function renderMediaList(container: HTMLElement, items: IMediaItem[], renderMap: TRenderMap = renderGpxMap): void {
    container.textContent = '';
    if (items.length === 0) {
        container.appendChild(element('p', 'No answers yet.'));
        return;
    }
    const withTrack = items.filter((item) => item.track.length > 0);
    const mapped = new Set(withTrack.slice(0, MAX_TRACK_MAPS));
    const list = element('ul', undefined, 'list-style:none;margin:0;padding:0');
    items.forEach((item) => list.appendChild(renderItem(item, mapped.has(item), renderMap)));
    container.appendChild(list);
    if (withTrack.length > MAX_TRACK_MAPS) {
        container.appendChild(
            element('p', `Maps are shown for the first ${MAX_TRACK_MAPS} tracks; the other ${withTrack.length - MAX_TRACK_MAPS} are listed with their file link.`, 'opacity:0.8'),
        );
    }
}

interface IVisualizerBase {
    surveyData: TAnswerRow[];
    dataNames: string[];
}

type TVisualizerCtor = new (question: unknown, data: TAnswerRow[], options?: object) => unknown;

/** The parts of the loaded `survey-analytics` module used here. */
export interface IAnalyticsVisualizerApi {
    VisualizationManager: {
        registerVisualizer: (questionType: string, ctor: TVisualizerCtor, index?: number, visualizerType?: string) => void;
    };
    VisualizerBase: new (question: unknown, data: TAnswerRow[], options?: object, type?: string) => IVisualizerBase;
}

const registeredOn = new WeakSet<object>();

/** Registers the list visualizer for photo, GPX and voice questions; once per loaded module. */
export function registerAnswerMediaVisualizers(analytics: IAnalyticsVisualizerApi): void {
    if (registeredOn.has(analytics.VisualizationManager)) return;
    registeredOn.add(analytics.VisualizationManager);

    class AnswerMediaVisualizer extends analytics.VisualizerBase {
        constructor(question: unknown, data: TAnswerRow[], options?: object) {
            super(question, data, options, 'answer-media');
        }

        // Called by the dashboard to fill the question's card (replaces the "not visualized" stub).
        async renderContentAsync(container: HTMLElement): Promise<HTMLElement> {
            renderMediaList(container, buildMediaItems(this.dataNames[0] ?? '', this.surveyData));
            return container;
        }
    }

    for (const type of MEDIA_QUESTION_TYPES) {
        analytics.VisualizationManager.registerVisualizer(type, AnswerMediaVisualizer, undefined, `answer-media-${type}`);
    }
}
