/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Presence over the host stream: a fake IHostRealtime emits a `plugin` event
 * named `presence`; the Designer hook keeps that payload.
 */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import {
    setWebHostServices,
    usePluginRealtime,
    type IHostRealtime,
    type IWebHostServices,
} from '@tpfwb/shared/plugin-sdk';

const users: IWebHostServices['users'] = {
    searchManaged: async () => ({ items: [], total: 0, page: 1, page_size: 20 }),
};

describe('presence over host', () => {
    let root: Root | null = null;
    let host: HTMLDivElement | null = null;

    afterEach(() => {
        act(() => {
            root?.unmount();
        });
        host?.remove();
        root = null;
        host = null;
        setWebHostServices(null);
    });

    it('presence over host', () => {
        let listener: ((data: unknown) => void) | undefined;
        const realtime: IHostRealtime = {
            subscribe(topic, event, next) {
                expect(topic).toBe('plugin/tpfwb-pl-survey_js/surveys%2F%7BsurveyId%7D%2Fediting/surveyId/18');
                expect(event).toBe('plugin');
                listener = next;
                return () => {
                    listener = undefined;
                };
            },
        };
        setWebHostServices({ users, pagePrompt: () => null, realtime });

        let latest: { type: string; userName?: string } | null = null;
        function Probe(): null {
            const result = usePluginRealtime<{ type: string; userName?: string }>({
                pluginId: 'tpfwb-pl-survey_js',
                topic: 'surveys/{surveyId}/editing',
                topicParams: { surveyId: '18' },
                event: 'presence',
            });
            latest = result.data;
            return null;
        }

        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
        act(() => {
            root?.render(createElement(Probe));
        });

        expect(listener).toBeTypeOf('function');

        act(() => {
            listener?.({
                pluginId: 'tpfwb-pl-survey_js',
                event: 'presence',
                payload: { type: 'presence', userName: 'Admin' },
            });
        });

        expect(latest).toEqual({ type: 'presence', userName: 'Admin' });
    });
});
