/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The native frame around the survey (load error, notices, loading text):
 * its texts come from the section where the editor set them, and it is drawn
 * with the app's UI components (HeroUI, light/dark) when the app hands them
 * over (`host.ui`, C35); an older app keeps the plain look.
 */

import { describe, expect, it } from 'vitest';

import { frameText, hostUi, loadingLabel } from '../../src/styles/SurveyJsStyle';

const component = (): null => null;

describe('frame texts', () => {
    it("shows the editor's text from the section, without its markup", () => {
        expect(frameText('<p>Bitte <b>erneut</b> anmelden</p>', 'Your session has expired.')).toBe('Bitte erneut anmelden');
        expect(loadingLabel({ loading: 'Umfrage wird geladen' })).toBe('Umfrage wird geladen');
    });

    it('falls back to the English default when the field is empty, so the participant always sees something', () => {
        expect(frameText(null, 'Retry')).toBe('Retry');
        expect(frameText('   ', 'Retry')).toBe('Retry');
        expect(frameText('<p></p>', 'Survey unavailable')).toBe('Survey unavailable');
        expect(loadingLabel({ loading: null })).toBe('Loading survey…');
    });
});

describe('frame look', () => {
    const base = {
        apiBaseUrl: () => '',
        getAccessToken: () => null,
        request: () => Promise.resolve({ ok: true, status: 200, data: null }),
    };

    it("uses the app's UI components when the app hands them over", () => {
        const ui = { MobileCard: component, MobileText: component, MobileButton: component };
        expect(hostUi({ ...base, ui } as never)).toBe(ui);
    });

    it('keeps the plain look on an older app or an incomplete set', () => {
        expect(hostUi(base as never)).toBeNull();
        expect(hostUi(null)).toBeNull();
        expect(hostUi({ ...base, ui: { MobileCard: component, MobileText: component } } as never)).toBeNull();
    });
});
