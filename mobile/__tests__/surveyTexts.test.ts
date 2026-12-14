/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The mobile shell and its WebView show the plugin's texts (`plugin.json`
 * `texts`, audience `mobile`) in the participant's language through the
 * optional `host.text`; a section text still wins, and an app without
 * `host.text` shows the English default.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
    MOBILE_TEXT_DEFAULTS,
    TEXT_KEY_PREFIX,
    buildSurveyTexts,
    hostText,
    type ITextHost,
} from '../src/styles/section';
import { missingHostFeature } from '../src/styles/SurveyJsStyle';

/** A host that knows the given full keys and answers any other key with the key, as the app does. */
function hostWith(texts: Record<string, string>): ITextHost {
    return { text: (key: string) => texts[key] ?? key };
}

describe('mobile survey texts', () => {
    it('empty section texts are filled from the host', () => {
        const host = hostWith({
            'tpfwb-pl-survey_js.mobile.not_displayed': 'Die Umfrage kann nicht angezeigt werden.',
            'tpfwb-pl-survey_js.mobile.unavailable': 'Umfrage nicht verfügbar',
            'tpfwb-pl-survey_js.mobile.retry': 'Nochmals',
        });

        const texts = buildSurveyTexts({ id: 3, fields: { label_load_error: '<p></p>' } }, host);

        expect(texts.notDisplayed).toBe('Die Umfrage kann nicht angezeigt werden.');
        expect(texts.loadError).toBe('Umfrage nicht verfügbar');
        expect(texts.retry).toBe('Nochmals');
        expect(texts.sendingLabel).toBe('Sending');
        expect(texts.done).toBeNull();
    });

    it('a section text still wins over the host text', () => {
        const host = hostWith({ 'tpfwb-pl-survey_js.mobile.retry': 'Nochmals' });

        const texts = buildSurveyTexts({ id: 3, fields: { btn_retry_label: 'Erneut' } }, host);

        expect(texts.retry).toBe('Erneut');
    });

    it('an app without host.text shows the English defaults', () => {
        const texts = buildSurveyTexts({ id: 3 }, {});

        expect(texts.notDisplayed).toBe('The survey could not be displayed.');
        expect(texts.errorTitle).toBe('Your answers could not be sent');
        expect(hostText(null, 'mobile.needs_navigation_to', { target: '/home' })).toBe(
            'SurveyJS needs host navigation to open "/home". Please update the TPF Workbench mobile app.',
        );
        expect(missingHostFeature(null)).toBe(
            'SurveyJS needs a newer TPF Workbench mobile app. Please update the app to take this survey.',
        );
    });

    it('names every text in full and fills its placeholders through the host', () => {
        const asked: Array<[string, unknown]> = [];
        const host: ITextHost = {
            text: (key, params) => {
                asked.push([key, params]);
                return 'Navigation fehlt für {{target}}'.replace('{{target}}', String(params?.target));
            },
        };

        expect(hostText(host, 'mobile.needs_navigation_to', { target: '/home' })).toBe('Navigation fehlt für /home');
        expect(asked).toEqual([['tpfwb-pl-survey_js.mobile.needs_navigation_to', { target: '/home' }]]);
    });

    it('every English default equals the declared mobile text', () => {
        const manifest = JSON.parse(readFileSync(resolve(process.cwd(), '..', 'plugin.json'), 'utf8')) as {
            id: string;
            texts: Array<{ key: string; default: string; audience: string }>;
        };
        const declared = Object.fromEntries(
            manifest.texts.filter((text) => text.audience === 'mobile').map((text) => [text.key, text.default]),
        );

        expect(`${manifest.id}.`).toBe(TEXT_KEY_PREFIX);
        expect(declared).toEqual(MOBILE_TEXT_DEFAULTS);
    });
});
