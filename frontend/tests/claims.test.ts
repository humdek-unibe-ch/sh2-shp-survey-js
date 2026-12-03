/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * A response opened by a link code is continued with the claim token the
 * server made on the first save: the browser keeps it under the server's name
 * for the code and sends it with every later call of that section.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ref = { pageId: 1, sectionId: 9, languageId: null, preview: false, routeParams: {} };
const claim = { key: 'k'.repeat(32), token: 'a'.repeat(64) };

function answer(data: unknown, status = 200): Response {
    return new Response(JSON.stringify({ data }), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('claim tokens', () => {
    const sent: Array<Record<string, string>> = [];
    const replies: Response[] = [];

    beforeEach(() => {
        vi.resetModules();
        window.localStorage.clear();
        sent.length = 0;
        vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { headers: Record<string, string> }) => {
            sent.push(init.headers);
            return replies.shift()!;
        }));
    });
    afterEach(() => vi.unstubAllGlobals());

    it('keeps the token of the first save and sends it after a reload', async () => {
        replies.push(answer({ responseId: 'R_1', claim }), answer(null));
        let api = await import('../src/api/surveys');
        await api.saveDraft('SV_1', ref, { pageNo: 0, payload: {} });
        expect(sent[0]).not.toHaveProperty('X-SurveyJs-Claim-Token');
        await api.fetchDraft('SV_1', ref).catch(() => undefined);
        expect(sent[1]).toHaveProperty('X-SurveyJs-Claim-Token', claim.token);

        vi.resetModules();
        replies.push(answer({ state: { claimKey: claim.key } }), answer(null), answer({ state: { claimKey: null } }), answer(null));
        api = await import('../src/api/surveys');
        await api.fetchPublishedSurvey('SV_1', ref);
        await api.fetchDraft('SV_1', ref).catch(() => undefined);
        expect(sent[3]).toHaveProperty('X-SurveyJs-Claim-Token', claim.token);

        await api.fetchPublishedSurvey('SV_1', ref);
        await api.fetchDraft('SV_1', ref).catch(() => undefined);
        expect(sent[5], 'a link without a code sends no token').not.toHaveProperty('X-SurveyJs-Claim-Token');
    });

    it('reports a response started elsewhere with the server reason', async () => {
        replies.push(answer({ reason: 'response_started_elsewhere' }, 409));
        const api = await import('../src/api/surveys');

        await expect(api.fetchDraft('SV_1', ref)).rejects.toMatchObject({ status: 409, reason: api.REASON_STARTED_ELSEWHERE });
    });
});
