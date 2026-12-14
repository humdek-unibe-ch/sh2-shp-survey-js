/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The Answers tab's dropdowns look like the host's Mantine Select through
 * `src/admin/dashboard/dashboard.css`. Guards that the stylesheet stays on
 * the dashboard (the survey and the Creator keep their own dropdowns),
 * follows the site theme and dark mode, and that the panel carries the
 * class it is scoped to.
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MantineProvider } from '@mantine/core';

import { SurveyAnalyticsPanel } from '../src/admin/dashboard/SurveyAnalyticsPanel';

const require = createRequire(import.meta.url);

const dashboardCss = readFileSync(resolve(__dirname, '../src/admin/dashboard/dashboard.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');
const mantineCss = readFileSync(require.resolve('@mantine/core/styles.css'), 'utf8');

function unique(matches: RegExpMatchArray | null): string[] {
    return [...new Set(matches ?? [])];
}

describe('Dashboard dropdown stylesheet', () => {
    it('scopes every rule to the dashboard panel', () => {
        const selectors = unique(dashboardCss.match(/[^{}]+(?=\{)/g))
            .flatMap((selector) => selector.split(','))
            .map((selector) => selector.trim())
            .filter((selector) => selector !== '' && !selector.startsWith('@'));
        expect(selectors.length).toBeGreaterThan(10);
        const unscoped = selectors.filter((selector) => !selector.includes('.tpfwb-pl-sjs-dashboard '));
        expect(unscoped).toEqual([]);
    });

    it('refers only to variables that Mantine defines', () => {
        const referenced = unique(dashboardCss.match(/--mantine-[a-z0-9-]+/g));
        expect(referenced.length).toBeGreaterThan(5);
        const unknown = referenced.filter((variable) => !mantineCss.includes(`${variable}:`));
        expect(unknown).toEqual([]);
    });

    it('copies no colour value, so the site theme and dark mode restyle the dropdowns', () => {
        const hardCoded = unique(dashboardCss.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|lch)\(\s*[\d.]/gi));
        expect(hardCoded).toEqual([]);
    });

    it('is the class the Answers panel renders its charts into', () => {
        const html = renderToStaticMarkup(
            <MantineProvider>
                <SurveyAnalyticsPanel results={{ surveyId: '25', definition: {}, rows: [] }} />
            </MantineProvider>,
        );
        expect(html).toContain('tpfwb-pl-sjs-dashboard');
    });
});
