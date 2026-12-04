/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The optional host services of renderer 0.4.0 (C27 to C29) as the survey
 * uses them: a file answer goes to the plugin's `/files` route through
 * `host.upload`; the guest key stays on the device so a guest finds an
 * unfinished survey again after the app was closed; only the app asks for the
 * microphone; and the runtime page may show the backend's signed file links.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
    IMobileHostRequest,
    IMobileHostResponse,
    IMobileHostServices,
    IMobileHostUploadRequest,
    IMobilePluginStorage,
} from '@selfhelp/shared/plugin-sdk';
import { appFileUrl } from '../../src/runtime/lifecycle';
import { permissionFor } from '../../src/styles/SurveyJsStyle';
import { BUILT_IMG_SRC, SURVEYJS_WEBVIEW_HTML, runtimeHtmlFor } from '../../src/webview/htmlAsset';

const ref = { pageId: 494, sectionId: 4141 };

function memoryStorage(initial: Record<string, string> = {}): IMobilePluginStorage & { items: Record<string, string> } {
    const items = { ...initial };
    return {
        items,
        getItem: async (key) => items[key] ?? null,
        setItem: async (key, value) => {
            items[key] = value;
        },
        removeItem: async (key) => {
            delete items[key];
        },
        clear: async () => {
            for (const key of Object.keys(items)) delete items[key];
        },
    };
}

function host(extra: Partial<IMobileHostServices> = {}): { host: IMobileHostServices; requests: IMobileHostRequest[] } {
    const requests: IMobileHostRequest[] = [];
    return {
        requests,
        host: {
            apiBaseUrl: () => 'https://cms.example.com',
            getAccessToken: () => null,
            request: async <TData>(req: IMobileHostRequest): Promise<IMobileHostResponse<TData>> => {
                requests.push(req);
                return { ok: true, status: 200, data: { data: { surveyId: 'k' } } as TData };
            },
            ...extra,
        },
    };
}

describe('a file answer', () => {
    it('is sent to the files route of its page and section, with its response and question, as base64', async () => {
        const { uploadSurveyFile } = await import('../../src/api/surveys');
        const sent: IMobileHostUploadRequest[] = [];
        const file = { key: 'uploads/form-files/9_ab12cd34_me.png', filename: 'me.png', mimeType: 'image/png', downloadUrl: '/api/plugins/sh2-shp-survey-js/files?k=1' };
        const upload = async <TData>(req: IMobileHostUploadRequest): Promise<IMobileHostResponse<TData>> => {
            sent.push(req);
            return { ok: true, status: 201, data: { data: file } as TData };
        };

        const stored = await uploadSurveyFile({ upload }, 'SV_1', ref, { responseId: 'R_1', questionName: 'photo', name: 'me.png', mimeType: 'image/png', base64: 'iVBORw0KGgo=' });

        expect(stored).toEqual(file);
        expect(sent[0]?.path).toBe('/cms-api/v1/plugins/sh2-shp-survey-js/published/SV_1/files');
        expect(sent[0]?.query).toMatchObject({ page_id: 494, section_id: 4141 });
        expect(sent[0]?.fields).toEqual({ responseId: 'R_1', questionName: 'photo' });
        expect(sent[0]?.files).toEqual([{ field: 'file', name: 'me.png', type: 'image/png', base64: 'iVBORw0KGgo=' }]);
    });

    it('carries the server reason when the file is refused', async () => {
        const { SurveyHostError, uploadSurveyFile } = await import('../../src/api/surveys');
        const upload = async <TData>(): Promise<IMobileHostResponse<TData>> => ({ ok: false, status: 422, data: null, error: 'This file type is not allowed.' });

        const refused = uploadSurveyFile({ upload }, 'SV_1', ref, { responseId: 'R_1', questionName: 'photo', name: 'a.exe', mimeType: '', base64: 'AA==' });

        await expect(refused).rejects.toBeInstanceOf(SurveyHostError);
        await expect(refused).rejects.toThrow('This file type is not allowed.');
    });
});

describe('the guest key', () => {
    beforeEach(() => {
        vi.resetModules();
    });

    it('is read back from the device, so a guest finds their unfinished survey after the app was closed', async () => {
        const { loadPublishedSurvey, restoreGuestKey } = await import('../../src/api/surveys');
        const stored = 'a'.repeat(32);
        const { host: app, requests } = host({ getPluginStorage: () => memoryStorage({ guest_key: stored }) });

        await restoreGuestKey(app);
        await loadPublishedSurvey(app, 'SV_1', ref);

        expect(requests[0]?.headers?.['X-SurveyJs-Guest-Key']).toBe(stored);
    });

    it('is made once and kept on the device under the plugin id', async () => {
        const { loadPublishedSurvey, restoreGuestKey } = await import('../../src/api/surveys');
        const storage = memoryStorage();
        const asked: string[] = [];
        const { host: app, requests } = host({
            getPluginStorage: (pluginId) => {
                asked.push(pluginId);
                return storage;
            },
        });

        await restoreGuestKey(app);
        await restoreGuestKey(app);
        await loadPublishedSurvey(app, 'SV_1', ref);

        expect([...new Set(asked)]).toEqual(['sh2-shp-survey-js']);
        expect(storage.items.guest_key).toMatch(/^[0-9a-f]{32}$/);
        expect(requests[0]?.headers?.['X-SurveyJs-Guest-Key']).toBe(storage.items.guest_key);
    });

    it('ignores a stored value that is not a key, and lives for the run on an app without device storage', async () => {
        const { loadPublishedSurvey, restoreGuestKey } = await import('../../src/api/surveys');
        const storage = memoryStorage({ guest_key: 'not-a-key' });
        const { host: app, requests } = host({ getPluginStorage: () => storage });
        await restoreGuestKey(app);
        expect(storage.items.guest_key).toMatch(/^[0-9a-f]{32}$/);

        vi.resetModules();
        const fresh = await import('../../src/api/surveys');
        const { host: oldApp, requests: oldRequests } = host();
        await fresh.restoreGuestKey(oldApp);
        await fresh.loadPublishedSurvey(oldApp, 'SV_1', ref);
        expect(String(oldRequests[0]?.headers?.['X-SurveyJs-Guest-Key'])).toMatch(/^[0-9a-f]{32}$/);

        await loadPublishedSurvey(app, 'SV_1', ref);
        expect(requests[0]?.headers?.['X-SurveyJs-Guest-Key']).toBe(storage.items.guest_key);
    });
});

describe('the microphone', () => {
    it('is asked of the app, which alone may ask the system', async () => {
        const kinds: string[] = [];
        const state = await permissionFor({ requestPermission: async (kind) => (kinds.push(kind), 'blocked') }, 'microphone', false);
        expect(state).toBe('blocked');
        expect(kinds).toEqual(['microphone']);
    });

    it('is unavailable on an older app, except in the web preview where the browser asks itself', async () => {
        expect(await permissionFor({}, 'microphone', false)).toBe('unavailable');
        expect(await permissionFor({}, 'microphone', true)).toBe('granted');
    });
});

describe('file links in the app', () => {
    it('go to the backend route of the signed link, which needs no token', () => {
        expect(appFileUrl('https://cms.example.com/', '/api/plugins/sh2-shp-survey-js/files?key=a&expires=1&signature=s')).toBe(
            'https://cms.example.com/cms-api/v1/plugins/sh2-shp-survey-js/files?key=a&expires=1&signature=s',
        );
    });

    it('are refused for any other link or without a backend', () => {
        expect(appFileUrl('https://cms.example.com', 'https://evil.example/x')).toBeNull();
        expect(appFileUrl('https://cms.example.com', '/api/auth/me')).toBeNull();
        expect(appFileUrl(null, '/api/plugins/sh2-shp-survey-js/files?key=a')).toBeNull();
    });
});

describe('the runtime page', () => {
    it('lets images and media load from https and from the backend, and keeps requests and scripts closed', () => {
        expect(SURVEYJS_WEBVIEW_HTML).toContain(BUILT_IMG_SRC);
        const html = runtimeHtmlFor('http://localhost:8000/');

        expect(html).toContain('img-src data: blob: https: http://localhost:8000; media-src blob: https: http://localhost:8000;');
        expect(html).toContain("connect-src 'none'");
        expect(html).toContain("script-src 'unsafe-inline'");
    });

    it('adds no source from an API base that is not a plain origin', () => {
        const html = runtimeHtmlFor("https://cms.example.com; script-src 'unsafe-eval'");
        expect(html).toContain('img-src data: blob: https:; media-src blob: https:;');
        expect(html).not.toContain("'unsafe-eval'");
        expect(runtimeHtmlFor(null)).toContain('img-src data: blob: https:; media-src blob: https:;');
    });
});
