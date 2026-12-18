/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fetchEditableResponse, submitSurveyAnswers } from '../src/api/surveys';

const ref = { pageId: 1, sectionId: 2, languageId: 1, preview: false, routeParams: {} };
const publicId = 'a1b2c3d4-e5f6-4789-8abc-def012345678';
const jobId = '11111111-2222-4333-8444-555555555555';

describe('public survey API ids and prompt', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('opens an edit by the record public id', async () => {
        const fetchMock = vi.fn(async () => new Response(JSON.stringify({
            data: { responseId: 'R_DONE', submittedAt: null, answers: { q1: 'yes' } },
        }), { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);

        const payload = await fetchEditableResponse('12', ref, publicId);

        expect(payload?.responseId).toBe('R_DONE');
        const url = String(fetchMock.mock.calls[0]?.[0]);
        expect(url).toContain(`record_id=${publicId}`);
        expect(url).not.toContain('responseId=');
    });

    it('sends an integer as record_id so the public route can refuse it', async () => {
        const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: 'not_found' }), { status: 404 }));
        vi.stubGlobal('fetch', fetchMock);

        await expect(fetchEditableResponse('12', ref, '12')).resolves.toBeNull();
        expect(String(fetchMock.mock.calls[0]?.[0])).toContain('record_id=12');
    });

    it('sends the host prompt with the submit body', async () => {
        const fetchMock = vi.fn(async () => new Response(JSON.stringify({
            data: { recordId: '3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b00', responseId: 'R_9', submittedAt: '2026-12-17T00:00:00Z' },
        }), { status: 201 }));
        vi.stubGlobal('fetch', fetchMock);

        await submitSurveyAnswers('12', ref, { q1: 'yes' }, { responseId: 'R_9' }, jobId);

        const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1] && (fetchMock.mock.calls[0][1] as RequestInit).body));
        expect(body.prompt).toBe(jobId);
        expect(body.answers).toEqual({ q1: 'yes' });
    });
});
