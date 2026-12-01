/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

import { describe, expect, it } from 'vitest';
import { Model, setupLocale } from 'survey-core';
import { surveyLocaleOf } from '../src/runtime/surveyLocale';
import { registerSurveyLocales } from '../src/runtime/surveyLocales';

/**
 * The survey speaks the page's language: the host passes its language code
 * (`de-CH`; web `page.locale`, app `values.language`), the survey takes the
 * language part, and SurveyJS's own words come in that language.
 */
describe('survey language', () => {
    it('takes the language part of the host language code', () => {
        expect(surveyLocaleOf('de-CH')).toBe('de');
        expect(surveyLocaleOf('fr_CH')).toBe('fr');
        expect(surveyLocaleOf('EN')).toBe('en');
    });

    it('leaves the survey in its default language when the host gives no usable code', () => {
        expect(surveyLocaleOf(null)).toBeNull();
        expect(surveyLocaleOf(undefined)).toBeNull();
        expect(surveyLocaleOf('')).toBeNull();
        expect(surveyLocaleOf(2)).toBeNull();
        expect(surveyLocaleOf('not a locale')).toBeNull();
    });

    it("shows SurveyJS's own buttons in German, French and Italian", () => {
        registerSurveyLocales(setupLocale);
        const model = new Model({ pages: [{ elements: [{ type: 'text', name: 'q' }] }, { elements: [{ type: 'text', name: 'r' }] }] });
        const nextText = (): string => (model as unknown as { pageNextText: string }).pageNextText;

        expect(nextText()).toBe('Next');
        model.locale = 'de';
        expect(nextText()).toBe('Weiter');
        model.locale = 'fr';
        expect(nextText()).toBe('Suivant');
        model.locale = 'it';
        expect(nextText()).toBe('Successivo');
    });
});
