/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Runtime submit reads the host `pagePrompt()` and sends it as `prompt`.
 */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MantineProvider } from '@mantine/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setWebHostServices, type IWebHostServices } from '@tpfwb/shared/plugin-sdk';
import type { IPluginApi } from '@tpfwb/shared/plugin-sdk';

import { SurveyRuntime } from '../src/runtime/SurveyRuntime';
import { setPluginApi } from '../src/runtime/pluginApi';

const JOB_ID = '11111111-2222-4333-8444-555555555555';

const users: IWebHostServices['users'] = {
    searchManaged: async () => ({ items: [], total: 0, page: 1, page_size: 20 }),
};

function publishedBody(): unknown {
    return {
        data: {
            surveyId: 'SV_12',
            name: 'Mood',
            themeCode: null,
            revision: 1,
            definition: { pages: [{ name: 'p1', elements: [{ type: 'text', name: 'q1', title: 'First' }] }] },
            extraParams: {},
            runtimeConfig: {
                restartOnRefresh: true,
                autoSaveIntervalSeconds: 0,
                timeoutMinutes: 0,
                savePdf: false,
                closeModalOnSave: false,
                redirectAtEnd: null,
                urlParams: false,
                oncePerUser: false,
                oncePerSchedule: false,
                autoSessionKey: false,
                keyedRows: false,
                labelSurveyDone: null,
                labelSurveyNotActive: null,
            },
            state: {
                isAuthenticated: true,
                viewer: 'user:3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b07',
                notActive: false,
                lockoutReason: null,
                draft: null,
                completedResponseId: null,
                claimKey: null,
            },
        },
    };
}

async function waitFor(predicate: () => boolean, timeoutMs = 8000): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        if (predicate()) {
            return;
        }
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 40));
        });
    }
    throw new Error('timed out waiting for the survey');
}

describe('sends the host\'s prompt', () => {
    let root: Root | null = null;
    let host: HTMLDivElement | null = null;

    beforeEach(() => {
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        Object.defineProperty(window, 'matchMedia', {
            writable: true,
            value: (query: string) => ({
                matches: false,
                media: query,
                onchange: null,
                addListener: () => undefined,
                removeListener: () => undefined,
                addEventListener: () => undefined,
                removeEventListener: () => undefined,
                dispatchEvent: () => false,
            }),
        });
        class ResizeObserverStub {
            observe(): void {}
            unobserve(): void {}
            disconnect(): void {}
        }
        Object.defineProperty(window, 'ResizeObserver', { writable: true, value: ResizeObserverStub });
        Object.defineProperty(globalThis, 'ResizeObserver', { writable: true, value: ResizeObserverStub });
    });

    afterEach(() => {
        act(() => {
            root?.unmount();
        });
        host?.remove();
        root = null;
        host = null;
        setWebHostServices(null);
        setPluginApi(null as unknown as IPluginApi);
        vi.unstubAllGlobals();
    });

    it('sends the host\'s prompt', async () => {
        const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = String(input);
            if (url.includes('/submit')) {
                return new Response(JSON.stringify({
                    data: { recordId: '3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b00', responseId: 'R_9', submittedAt: '2026-12-17T00:00:00Z' },
                }), { status: 201 });
            }
            if (url.includes('/progress') && (init?.method ?? 'GET') === 'GET') {
                return new Response(JSON.stringify({ data: null }), { status: 200 });
            }
            return new Response(JSON.stringify(publishedBody()), { status: 200 });
        });
        vi.stubGlobal('fetch', fetchMock);
        setPluginApi({
            pluginId: 'tpfwb-pl-survey_js',
            sanitizeHtml: (html: string) => html,
            text: (key: string) => key,
            isFeatureEnabled: () => false,
        } as unknown as IPluginApi);
        setWebHostServices({ users, pagePrompt: () => JOB_ID });

        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
        act(() => {
            root?.render(createElement(MantineProvider, null, createElement(SurveyRuntime, {
                section: { id: 2, fields: { survey_id: 'SV_12' } },
                page: { id: 1, languageId: 1, preview: false, routeParams: {} },
            })));
        });

        await waitFor(() => [...document.querySelectorAll('button')].some((button) => /complete/i.test(button.textContent ?? '')));
        const complete = [...document.querySelectorAll('button')].find((button) => /complete/i.test(button.textContent ?? ''));
        expect(complete).toBeDefined();
        act(() => {
            complete?.click();
        });

        await waitFor(() => fetchMock.mock.calls.some((call) => String(call[0]).includes('/submit')));
        const submit = fetchMock.mock.calls.find((call) => String(call[0]).includes('/submit'));
        const body = JSON.parse(String((submit?.[1] as RequestInit | undefined)?.body));
        expect(body.prompt).toBe(JOB_ID);
    }, 15000);
});
