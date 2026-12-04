/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The Leaflet map of a GPX answer, for the web runtime. Kept out of `gpx.ts`
 * so the app's WebView, which shares the question code, does not bundle
 * Leaflet or load map tiles.
 */

import type { IGpxTrack } from './gpx';

export async function renderGpxMap(mapEl: HTMLElement, track: IGpxTrack): Promise<void> {
    if (typeof window === 'undefined' || track.sampledPoints.length === 0) return;
    const first = track.sampledPoints[0];
    if (!first) return;
    try {
        const leaflet = (await import('leaflet')) as unknown as {
            map: (el: HTMLElement) => { setView: (latlng: [number, number], zoom: number) => unknown; fitBounds: (bounds: unknown) => unknown; remove: () => void };
            tileLayer: (url: string, opts?: Record<string, unknown>) => { addTo: (m: unknown) => unknown };
            polyline: (points: Array<[number, number]>, opts?: Record<string, unknown>) => {
                addTo: (m: unknown) => { getBounds: () => unknown };
            };
        };
        const map = leaflet.map(mapEl);
        map.setView([first.lat, first.lon], 13);
        leaflet
            .tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                maxZoom: 19,
                attribution: '© OpenStreetMap',
            })
            .addTo(map);
        const line = leaflet
            .polyline(
                track.sampledPoints.map((p) => [p.lat, p.lon] as [number, number]),
                { color: '#1976d2', weight: 3 },
            )
            .addTo(map);
        map.fitBounds(line.getBounds());
    } catch {
        mapEl.textContent = 'Leaflet map unavailable.';
    }
}
