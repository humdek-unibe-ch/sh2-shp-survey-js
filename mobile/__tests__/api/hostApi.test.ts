/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * SurveyJS mobile API client tests (host-services backed).
 *
 * The mobile renderer never owns authenticated network access: every call goes
 * through `IMobileHostServices.request`. These tests use a recording fake host
 * to assert the client:
 *   - targets the correct plugin route + method,
 *   - unwraps the TPF Workbench API envelope (`data.data` -> inner payload),
 *   - builds the `extraParams[...]` query + the runtime-config echo as a
 *     `config` QUERY param (NOT a custom header — a custom request header
 *     trips the backend CORS allow-list and fails cross-origin with a
 *     "Network Error"; the query form is CORS-safe and the backend reads it),
 *   - maps non-ok responses to `SurveyHostError` with the backend `reason`,
 *   - flags session expiry so the shell can branch.
 */

import { describe, expect, it } from 'vitest';

import type { IMobileHostRequest, IMobileHostResponse, IMobileHostServices } from '@tpfwb/shared/plugin-sdk';
import {
    SurveyHostError,
    discardProgress,
    fetchDraft,
    loadPublishedSurvey,
    saveProgress,
    submitSurvey,
} from '../../src/api/surveys';

function recordingHost(
    responder: (req: IMobileHostRequest) => IMobileHostResponse,
): { host: IMobileHostServices; calls: IMobileHostRequest[] } {
    const calls: IMobileHostRequest[] = [];
    const host: IMobileHostServices = {
        apiBaseUrl: () => 'https://cms.example.com',
        getAccessToken: () => 'token',
        request: async <TData>(req: IMobileHostRequest): Promise<IMobileHostResponse<TData>> => {
            calls.push(req);
            return responder(req) as IMobileHostResponse<TData>;
        },
    };
    return { host, calls };
}

const ok = (data: unknown): IMobileHostResponse => ({ ok: true, status: 200, data: { data } });
const ref = { pageId: 494, sectionId: 4141 };

/** Every call names page and section in the query and carries the run's guest key in a header, never in the URL. */
function expectSectionQuery(req: IMobileHostRequest, extra: Record<string, unknown> = {}): void {
    expect(req.query).toMatchObject({ page_id: 494, section_id: 4141, ...extra });
    expect(req.query).not.toHaveProperty('guest_key');
    expect(String(req.headers?.['X-SurveyJs-Guest-Key'])).toMatch(/^[0-9a-f]{32}$/);
}

describe('loadPublishedSurvey', () => {
    it('GETs the published route for its page and section, sends no config of its own, and unwraps the envelope', async () => {
        const { host, calls } = recordingHost(() => ok({ surveyId: 'k', definition: { pages: [] }, extraParams: {} }));
        const published = await loadPublishedSurvey(host, 'my key', ref);

        expect(published.surveyId).toBe('k');
        const req = calls[0];
        expect(req.method).toBe('GET');
        expect(req.path).toBe('/cms-api/v1/plugins/tpfwb-pl-survey_js/published/my%20key');
        expectSectionQuery(req);
        expect(req.query).not.toHaveProperty('config');
        // Only the declared guest header: anything else would trip the backend CORS allow-list cross-origin.
        expect(Object.keys(req.headers ?? {})).toEqual(['X-SurveyJs-Guest-Key']);
    });

    it('keeps one guest key for the whole app run', async () => {
        const { host, calls } = recordingHost(() => ok({ surveyId: 'k', definition: {}, extraParams: {} }));
        await loadPublishedSurvey(host, 'k', ref);
        await loadPublishedSurvey(host, 'k', ref);

        expect(calls[0].headers?.['X-SurveyJs-Guest-Key']).toBe(calls[1].headers?.['X-SurveyJs-Guest-Key']);
    });
});

describe('saveProgress / fetchDraft', () => {
    it('PUTs progress and GETs the draft on the progress route', async () => {
        const { host, calls } = recordingHost((req) =>
            req.method === 'PUT'
                ? ok({ responseId: 'R_1', pageNo: 1, payload: {}, lastSavedAt: 't' })
                : ok({ responseId: 'R_1', pageNo: 1, payload: { data: { q: 1 } }, lastSavedAt: 't' }),
        );

        const saved = await saveProgress(host, 'k', ref, { responseId: 'R_1', pageNo: 1, payload: { q: 1 } });
        expect(saved.responseId).toBe('R_1');
        expect(calls[0].method).toBe('PUT');
        expect(calls[0].path).toBe('/cms-api/v1/plugins/tpfwb-pl-survey_js/published/k/progress');
        expectSectionQuery(calls[0]);

        const draft = await fetchDraft(host, 'k', ref, 'R_1');
        expect(draft?.responseId).toBe('R_1');
        expect(calls[1].method).toBe('GET');
        expectSectionQuery(calls[1], { responseId: 'R_1' });
    });
});

describe('discardProgress', () => {
    it('DELETEs the progress of the response on the progress route', async () => {
        const { host, calls } = recordingHost(() => ok(null));
        await discardProgress(host, 'k', ref, 'R_7');

        expect(calls[0].method).toBe('DELETE');
        expect(calls[0].path).toBe('/cms-api/v1/plugins/tpfwb-pl-survey_js/published/k/progress');
        expectSectionQuery(calls[0], { responseId: 'R_7' });
    });
});

describe('submitSurvey', () => {
    it('POSTs the answers and which response this is, never a limit', async () => {
        const { host, calls } = recordingHost(() => ok({ recordId: '3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b00', responseId: 'R_9', submittedAt: '2026-06-24T00:00:00Z' }));
        const result = await submitSurvey(host, 'k', ref, { q1: 'a' }, { responseId: 'R_9', progress: { pageNo: 2 } });

        expect(result.responseId).toBe('R_9');
        expect(calls[0].method).toBe('POST');
        expect(calls[0].path).toBe('/cms-api/v1/plugins/tpfwb-pl-survey_js/published/k/submit');
        expectSectionQuery(calls[0]);
        expect(calls[0].body).toEqual({ answers: { q1: 'a' }, enforce: { responseId: 'R_9', editMode: false, progress: { pageNo: 2 } } });
    });

    it('sends the host prompt when pagePrompt answers a public id', async () => {
        const jobId = '11111111-2222-4333-8444-555555555555';
        const { host, calls } = recordingHost(() => ok({ recordId: '3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b00', responseId: 'R_9', submittedAt: '2026-06-24T00:00:00Z' }));
        host.pagePrompt = () => jobId;

        await submitSurvey(host, 'k', ref, { q1: 'a' }, { responseId: 'R_9', progress: { pageNo: 2 } });

        expect(calls[0].body).toEqual({
            answers: { q1: 'a' },
            enforce: { responseId: 'R_9', editMode: false, progress: { pageNo: 2 } },
            prompt: jobId,
        });
    });

    it('reads a refusal reason from the TPF Workbench envelope', async () => {
        const { host } = recordingHost(() => ({
            ok: false,
            status: 409,
            data: { status: 409, error: 'Not open', data: { reason: 'not_active' } },
        }));
        await expect(submitSurvey(host, 'k', ref, {})).rejects.toMatchObject({ status: 409, reason: 'not_active' });
    });

    it('maps a backend lifecycle error to SurveyHostError with its reason', async () => {
        const { host } = recordingHost(() => ({
            ok: false,
            status: 409,
            data: { reason: 'already_submitted_once' },
            reason: 'already_submitted_once',
            error: 'Already submitted',
        }));
        await expect(submitSurvey(host, 'k', ref, {})).rejects.toMatchObject({
            name: 'SurveyHostError',
            status: 409,
            reason: 'already_submitted_once',
            sessionExpired: false,
        });
    });

    it('flags session expiry on an unrecoverable 401', async () => {
        const { host } = recordingHost(() => ({ ok: false, status: 401, data: null, sessionExpired: true }));
        const err = await submitSurvey(host, 'k', ref, {}).catch((e) => e);
        expect(err).toBeInstanceOf(SurveyHostError);
        expect((err as SurveyHostError).sessionExpired).toBe(true);
    });
});
