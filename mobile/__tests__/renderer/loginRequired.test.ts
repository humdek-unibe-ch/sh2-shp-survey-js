/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * A survey for signed-in users, opened by someone who never signed in: the
 * host turns every 401 it cannot refresh into an expired session, so the
 * shell must tell "sign in" (the section's `label_login_required`) apart
 * from "your session expired" by whether the app holds a token at all.
 */

import { describe, expect, it } from 'vitest';

import { SurveyHostError } from '../../src/api/surveys';
import { needsLogin } from '../../src/styles/SurveyJsStyle';

const signedOut = { getAccessToken: (): string | null => null };
const signedIn = { getAccessToken: (): string | null => 'token' };

describe('needsLogin', () => {
    it('asks a participant who never signed in to sign in, even when the host flags the 401 as expired', () => {
        const refused = new SurveyHostError('Unauthorized', 401, undefined, true);
        expect(needsLogin(refused, signedOut)).toBe(true);
        expect(needsLogin(new SurveyHostError('Login', 403, 'authentication_required'), signedOut)).toBe(true);
    });

    it('keeps "session expired" for a participant who was signed in', () => {
        expect(needsLogin(new SurveyHostError('Unauthorized', 401, undefined, true), signedIn)).toBe(false);
    });

    it('leaves other refusals to the error state', () => {
        expect(needsLogin(new SurveyHostError('Not found', 404), signedOut)).toBe(false);
        expect(needsLogin(new SurveyHostError('Unauthorized', 401), null)).toBe(false);
    });
});
