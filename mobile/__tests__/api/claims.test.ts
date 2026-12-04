/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Guest secrets in the app: an app without a secure random source takes its
 * guest key from the server, and the claim token of a link code's response is
 * kept in the plugin's device storage.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { IMobileHostRequest, IMobileHostResponse, IMobileHostServices } from '@selfhelp/shared/plugin-sdk';

const ref = { pageId: 494, sectionId: 4141 };
const claim = { key: 'k'.repeat(32), token: 'a'.repeat(64) };

describe('guest secrets in the app', () => {
    const items: Record<string, string> = {};
    const requests: IMobileHostRequest[] = [];
    const replies: unknown[] = [];
    const host: IMobileHostServices = {
        apiBaseUrl: () => 'https://cms.example.com',
        getAccessToken: () => null,
        request: async <TData>(req: IMobileHostRequest): Promise<IMobileHostResponse<TData>> => {
            requests.push(req);
            return { ok: true, status: 200, data: { data: replies.shift() } as TData };
        },
        getPluginStorage: () => ({
            getItem: async (key) => items[key] ?? null,
            setItem: async (key, value) => {
                items[key] = value;
            },
            removeItem: async (key) => {
                delete items[key];
            },
            clear: async () => undefined,
        }),
    };

    beforeEach(() => {
        vi.resetModules();
        for (const key of Object.keys(items)) delete items[key];
        requests.length = 0;
    });
    afterEach(() => vi.unstubAllGlobals());

    it('takes the guest key the server made when the app has no secure random source', async () => {
        vi.stubGlobal('crypto', undefined);
        const api = await import('../../src/api/surveys');
        const guestKey = 'AB'.repeat(16);
        replies.push({ state: { guestKey } }, null);

        await api.restoreGuestKey(host);
        await api.loadPublishedSurvey(host, 'SV_1', ref);
        await api.fetchDraft(host, 'SV_1', ref);

        expect(requests[0]?.query).not.toHaveProperty('guest_key');
        expect(requests[1]?.query?.guest_key).toBe(guestKey);
        expect(items.guest_key).toBe(guestKey);
    });

    it('keeps the claim token on the device and sends it after a restart', async () => {
        let api = await import('../../src/api/surveys');
        replies.push({ responseId: 'R_1', claim });
        await api.saveProgress(host, 'SV_1', ref, { pageNo: 0, payload: {} });

        vi.resetModules();
        api = await import('../../src/api/surveys');
        replies.push({ state: { claimKey: claim.key } }, null);
        await api.loadPublishedSurvey(host, 'SV_1', ref);
        await api.fetchDraft(host, 'SV_1', ref);

        expect(requests[2]?.query?.claim_token).toBe(claim.token);
    });

    it('sends the guest key and the claim token as headers in the app, never in the URL', async () => {
        const rn = (await import('react-native')) as unknown as { Platform: { OS: string } };
        rn.Platform.OS = 'ios';
        try {
            const api = await import('../../src/api/surveys');
            replies.push({ responseId: 'R_1', claim }, { state: { claimKey: claim.key } }, null);
            await api.saveProgress(host, 'SV_1', ref, { pageNo: 0, payload: {} });
            await api.loadPublishedSurvey(host, 'SV_1', ref);
            await api.fetchDraft(host, 'SV_1', ref, 'R_1');

            for (const req of requests) {
                expect(req.query).toMatchObject({ page_id: 494, section_id: 4141 });
                expect(req.query).not.toHaveProperty('guest_key');
                expect(req.query).not.toHaveProperty('claim_token');
                expect(req.headers?.['X-SurveyJs-Guest-Key']).toMatch(/^[0-9a-f]{32}$/);
            }
            expect(requests[0]?.headers).not.toHaveProperty('X-SurveyJs-Claim-Token');
            expect(requests[2]?.headers?.['X-SurveyJs-Claim-Token']).toBe(claim.token);
            expect(requests[2]?.query?.responseId).toBe('R_1');
        } finally {
            rn.Platform.OS = 'web';
        }
    });
});
