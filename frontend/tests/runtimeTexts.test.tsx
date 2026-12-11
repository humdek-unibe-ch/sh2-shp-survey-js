/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The runtime's own messages are the plugin's texts (`plugin.json` `texts`),
 * read through the host in the visitor's language (`IPluginApi.text`); a
 * section text still wins, and the English default stays for a host that does
 * not know the text yet.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MantineProvider } from '@mantine/core';
import type { IPluginApi } from '@selfhelp/shared/plugin-sdk';

import manifest from '../../plugin.json';
import { SurveyUnavailable, runtimeText } from '../src/runtime/SurveyRuntime';
import { setPluginApi } from '../src/runtime/pluginApi';

function hostWith(texts: Record<string, string>): void {
    setPluginApi({
        pluginId: 'sh2-shp-survey-js',
        sanitizeHtml: (html: string) => html,
        text: (key: string) => texts[key] ?? key,
    } as unknown as IPluginApi);
}

function render(element: React.ReactElement): string {
    return renderToStaticMarkup(<MantineProvider>{element}</MantineProvider>);
}

describe('runtime texts', () => {
    afterEach(() => setPluginApi(null as unknown as IPluginApi));

    it('host text wins', () => {
        hostWith({ 'runtime.unavailable': 'Umfrage nicht verfügbar' });

        const html = render(<SurveyUnavailable loadError={null} message="HTTP 404" />);

        expect(html).toContain('Umfrage nicht verfügbar');
        expect(html).not.toContain('Survey unavailable');
    });

    it('a section text still wins over the host text', () => {
        hostWith({ 'runtime.unavailable': 'Umfrage nicht verfügbar' });

        const html = render(<SurveyUnavailable loadError="Nicht erreichbar" message="HTTP 404" />);

        expect(html).toContain('Nicht erreichbar');
        expect(html).not.toContain('Umfrage nicht verfügbar');
    });

    it('keeps the English default when the host answers with the key', () => {
        hostWith({});

        expect(runtimeText('runtime.unavailable', 'Survey unavailable')).toBe('Survey unavailable');
        expect(runtimeText('runtime.not_available', 'Survey not available: {{detail}}', { detail: 'HTTP 404' })).toBe(
            'Survey not available: HTTP 404',
        );
    });

    it('every web text the runtime reads is declared with its English default', () => {
        const declared = new Map(
            (manifest.texts as Array<{ key: string; default: string; audience: string }>)
                .filter((text) => text.audience === 'web')
                .map((text) => [text.key, text.default]),
        );

        expect(declared.get('runtime.unavailable')).toBe('Survey unavailable');
        expect(declared.get('runtime.submit_failed_title')).toBe('Your answers could not be sent');
        expect(declared.get('runtime.submit_failed_text')).toBe('Please try again later. Your answers so far are kept on this device.');
        expect(declared.get('runtime.loading')).toBe('Loading');
        expect(declared.get('runtime.started_elsewhere')).toBe(
            'This survey was already started on another device or by someone else. To continue, open it where it was started.',
        );
        expect(declared.get('runtime.save_pdf')).toBe('Save as PDF');

        const source = readFileSync(resolve(process.cwd(), 'src/runtime/SurveyRuntime.tsx'), 'utf8');
        const calls = [...source.matchAll(/runtimeText\(\s*'([^']+)',\s*'([^']*)'/g)];
        expect(calls.length).toBeGreaterThanOrEqual(9);
        for (const [, key, english] of calls) {
            expect(declared.get(key as string), key).toBe(english);
        }
    });
});
