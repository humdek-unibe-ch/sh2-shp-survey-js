/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
    MAX_TRACK_MAPS,
    buildMediaItems,
    formatDistance,
    formatDuration,
    registerAnswerMediaVisualizers,
    renderMediaList,
    safeFileUrl,
} from '../src/admin/dashboard/answerMedia';
import type { IAnalyticsVisualizerApi, TAnswerRow, TRenderMap } from '../src/admin/dashboard/answerMedia';

const LINK = '/api/plugins/tpfwb-pl-survey_js/files?k=ab12&e=1&s=sig';

const photoRow: TAnswerRow = {
    record_id: 7,
    date: '2026-11-30 10:00:00',
    photo: [
        { name: 'a.jpg', type: 'image/jpeg', content: JSON.stringify({ key: 'k1', url: LINK, filename: 'a.jpg', mimeType: 'image/jpeg' }) },
        { name: 'notes.pdf', type: 'application/pdf', content: JSON.stringify({ key: 'k2', url: LINK, filename: 'notes.pdf', mimeType: 'application/pdf' }) },
    ],
};

describe('answers of the file, voice and GPX questions as list items', () => {
    it('lists every uploaded file of a photo answer with its link', () => {
        const [item] = buildMediaItems('photo', [photoRow]);

        expect(item?.label).toBe('Record 7');
        expect(item?.date).toBe('2026-11-30 10:00:00');
        expect(item?.files).toEqual([
            { name: 'a.jpg', href: LINK, mimeType: 'image/jpeg' },
            { name: 'notes.pdf', href: LINK, mimeType: 'application/pdf' },
        ]);
    });

    it('reads a voice note with its link, type and duration', () => {
        const rows = [{ record_id: 3, voice: { key: 'k', url: LINK, filename: 'recording-1.webm', durationMs: 65400, mimeType: 'audio/webm' } }];
        const [item] = buildMediaItems('voice', rows);

        expect(item?.files).toEqual([{ name: 'recording-1.webm', href: LINK, mimeType: 'audio/webm' }]);
        expect(item?.durationMs).toBe(65400);
    });

    it('reads a GPX track with its summary and sampled points', () => {
        const sampledPoints = [{ lat: 46.9, lon: 7.4 }, { lat: 46.91, lon: 7.41 }];
        const rows = [{ response_id: 'R_9', track: { key: 'k', url: LINK, filename: 'run.gpx', sampledPoints, distanceMeters: 1234.5, pointCount: 880 } }];
        const [item] = buildMediaItems('track', rows);

        expect(item?.label).toBe('Response R_9');
        expect(item?.files[0]).toEqual({ name: 'run.gpx', href: LINK, mimeType: '' });
        expect(item?.distanceMeters).toBe(1234.5);
        expect(item?.pointCount).toBe(880);
        expect(item?.track).toEqual(sampledPoints);
    });

    it('skips rows without an answer and falls back on the row position for the label', () => {
        const items = buildMediaItems('photo', [
            { other: 1 },
            { photo: [] },
            { photo: null },
            { photo: [{ name: 'x.png', type: 'image/png', content: JSON.stringify({ key: 'k', url: LINK, filename: 'x.png', mimeType: 'image/png' }) }] },
        ]);

        expect(items).toHaveLength(1);
        expect(items[0]?.label).toBe('Answer 4');
        expect(items[0]?.files[0]?.href).toBe(LINK);
    });

    it('refuses a bare URL in file content (only the JSON pointer from toClient is accepted)', () => {
        const items = buildMediaItems('photo', [{ photo: [{ name: 'x.png', content: LINK }] }]);
        expect(items[0]?.files[0]?.href).toBeNull();
    });

    it('never links to anything but the plugin file path, so a typed-in URL cannot become a link', () => {
        expect(safeFileUrl(LINK)).toBe(LINK);
        expect(safeFileUrl('javascript:alert(1)')).toBeNull();
        expect(safeFileUrl('https://evil.example/files?x=1')).toBeNull();
        expect(safeFileUrl('//evil.example/api/plugins/x/files?k=1')).toBeNull();
        expect(safeFileUrl(undefined)).toBeNull();

        const [item] = buildMediaItems('track', [{ track: { filename: 'run.gpx', url: 'javascript:alert(1)' } }]);
        expect(item?.files).toEqual([{ name: 'run.gpx', href: null, mimeType: '' }]);
    });

    it('formats durations and distances', () => {
        expect(formatDuration(65400)).toBe('1:05');
        expect(formatDuration(0)).toBe('0:00');
        expect(formatDistance(850)).toBe('850 m');
        expect(formatDistance(12345)).toBe('12.35 km');
    });
});

describe('list drawn into the dashboard card', () => {
    it('shows a link, an image thumbnail and a player, and escapes names', () => {
        const container = document.createElement('div');
        renderMediaList(container, [
            ...buildMediaItems('photo', [photoRow]),
            ...buildMediaItems('voice', [{ record_id: 3, voice: { url: LINK, filename: '<b>rec</b>.webm', durationMs: 5000, mimeType: 'audio/webm' } }]),
        ]);

        // a.jpg: preview + name; notes.pdf: name; recording: name
        const links = container.querySelectorAll('a');
        expect(links).toHaveLength(4);
        expect(links[0]?.getAttribute('href')).toBe(LINK);
        expect(links[0]?.getAttribute('rel')).toBe('noopener noreferrer');
        expect(container.querySelectorAll('img')).toHaveLength(1);
        expect(container.querySelector('img')?.getAttribute('alt')).toBe('a.jpg');
        const audio = container.querySelector('audio');
        expect(audio?.controls).toBe(true);
        expect(audio?.getAttribute('src')).toBe(LINK);
        expect(container.querySelector('b')).toBeNull();
        expect(container.textContent).toContain('Duration 0:05');
    });

    it('previews an image at 160 px that opens the file, and gives any other file an icon', () => {
        const container = document.createElement('div');
        renderMediaList(
            container,
            buildMediaItems('photo', [
                photoRow,
                {
                    photo: [
                        {
                            name: 'qa-app.txt',
                            type: 'text/plain',
                            content: JSON.stringify({ key: 'k3', url: LINK, filename: 'qa-app.txt', mimeType: 'text/plain' }),
                        },
                    ],
                },
            ]),
        );

        const images = container.querySelectorAll('img');
        expect(images).toHaveLength(1);
        expect(images[0]?.alt).toBe('a.jpg');
        expect(images[0]?.style.width).toBe('160px');
        const preview = images[0]?.closest('a');
        expect(preview?.getAttribute('href')).toBe(LINK);
        expect(preview?.target).toBe('_blank');
        // The text file and the pdf have an icon and no picture.
        const rows = [...container.querySelectorAll('li')].flatMap((li) => [...li.querySelectorAll(':scope > div > div')]);
        const textRow = rows.find((row) => row.textContent === 'qa-app.txt');
        expect(textRow?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
        expect(textRow?.querySelector('img')).toBeNull();
    });

    it('says so when nobody has answered', () => {
        const container = document.createElement('div');
        renderMediaList(container, []);

        expect(container.textContent).toBe('No answers yet.');
    });
});

describe('registration with survey-analytics', () => {
    class FakeBase {
        dataNames: string[];
        surveyData: TAnswerRow[];
        constructor(public question: { name: string }, data: TAnswerRow[], _options?: object, public type?: string) {
            this.dataNames = [question.name];
            this.surveyData = data;
        }
    }

    type TCtor = new (question: unknown, data: TAnswerRow[]) => unknown;

    function fakeAnalytics() {
        const registered: Array<{ type: string; ctor: TCtor; visualizerType?: string }> = [];
        const api = {
            VisualizationManager: {
                registerVisualizer: (type: string, ctor: TCtor, _index?: number, visualizerType?: string) => {
                    registered.push({ type, ctor, visualizerType });
                },
            },
            VisualizerBase: FakeBase,
        } as unknown as IAnalyticsVisualizerApi;
        return { api, registered };
    }

    it('registers one visualizer for the photo, GPX and voice question types, once', () => {
        const { api, registered } = fakeAnalytics();
        registerAnswerMediaVisualizers(api);
        registerAnswerMediaVisualizers(api);

        expect(registered.map((entry) => entry.type)).toEqual(['file', 'gpx', 'microphone']);
        expect(new Set(registered.map((entry) => entry.ctor)).size).toBe(1);
    });

    it('fills the card from the answers of the question it is made for', async () => {
        const { api, registered } = fakeAnalytics();
        registerAnswerMediaVisualizers(api);
        const Visualizer = registered[0]?.ctor as TCtor;
        const visualizer = new Visualizer({ name: 'photo' }, [photoRow]) as { renderContentAsync: (el: HTMLElement) => Promise<HTMLElement> };

        const container = document.createElement('div');
        await visualizer.renderContentAsync(container);

        expect(container.querySelectorAll('a')).toHaveLength(3);
    });
});


describe('map of a GPX answer', () => {
    const track = (n: number): TAnswerRow => ({
        record_id: n,
        track: { url: LINK, filename: `run-${n}.gpx`, sampledPoints: [{ lat: 46.9, lon: 7.4 }, { lat: 46.91, lon: 7.41 }], distanceMeters: 2690, pointCount: 3 },
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('draws the sampled points on a labelled map next to the summary and the file link', () => {
        const renderMap = vi.fn<TRenderMap>(async () => undefined);
        const container = document.createElement('div');
        renderMediaList(container, buildMediaItems('track', [track(1)]), renderMap);

        const map = container.querySelector('[role="region"]');
        expect(map?.getAttribute('aria-label')).toBe('Map of the GPX track, 2.69 km');
        expect(renderMap).toHaveBeenCalledTimes(1);
        expect(renderMap).toHaveBeenCalledWith(map, {
            sampledPoints: [{ lat: 46.9, lon: 7.4 }, { lat: 46.91, lon: 7.41 }],
            distanceMeters: 2690,
            pointCount: 3,
        });
        expect(container.textContent).toContain('3 points · 2.69 km');
        expect(container.querySelector('a')?.textContent).toBe('run-1.gpx');
    });

    it('draws a map only when it scrolls into view', () => {
        const callbacks: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = [];
        vi.stubGlobal(
            'IntersectionObserver',
            class {
                constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
                    callbacks.push(callback);
                }
                observe(): void {}
                disconnect(): void {}
            },
        );
        const renderMap = vi.fn<TRenderMap>(async () => undefined);
        renderMediaList(document.createElement('div'), buildMediaItems('track', [track(1)]), renderMap);
        expect(renderMap).not.toHaveBeenCalled();

        callbacks[0]?.([{ isIntersecting: true }]);
        expect(renderMap).toHaveBeenCalledTimes(1);
    });

    it('maps the first ten tracks and says so for the rest, which keep their file link', () => {
        const renderMap = vi.fn<TRenderMap>(async () => undefined);
        const container = document.createElement('div');
        renderMediaList(container, buildMediaItems('track', Array.from({ length: 12 }, (_, i) => track(i + 1))), renderMap);

        expect(renderMap).toHaveBeenCalledTimes(MAX_TRACK_MAPS);
        expect(container.querySelectorAll('[role="region"]')).toHaveLength(MAX_TRACK_MAPS);
        expect(container.querySelectorAll('li a')).toHaveLength(12);
        expect(container.textContent).toContain('the other 2 are listed with their file link');
    });

    it('draws no map for an answer without sampled points', () => {
        const renderMap = vi.fn<TRenderMap>(async () => undefined);
        const container = document.createElement('div');
        renderMediaList(container, buildMediaItems('track', [{ track: { url: LINK, filename: 'old.gpx' } }]), renderMap);

        expect(renderMap).not.toHaveBeenCalled();
        expect(container.querySelector('[role="region"]')).toBeNull();
    });
});
