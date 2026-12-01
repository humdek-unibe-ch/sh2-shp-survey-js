/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { describe, expect, it } from 'vitest';
import type { IPluginApi } from '@selfhelp/shared/plugin-sdk';

import { customQuestionOptions } from '../src/custom-questions/customQuestionFlags';

const api = (isFeatureEnabled: (key: string) => boolean, richTextEditor: unknown = null): IPluginApi =>
    ({ isFeatureEnabled, richTextEditor }) as unknown as IPluginApi;

describe('flags for registering the custom questions', () => {
    it('takes each question type from the host feature flags', () => {
        const enabled = new Set(['gpx', 'microphone']);

        expect(customQuestionOptions(api((key) => enabled.has(key))).flags).toEqual({
            gpx: true,
            video: false,
            microphone: true,
            richText: false,
        });
    });

    it('keeps the defaults without a host api: rich text on, the rest off', () => {
        expect(customQuestionOptions(null)).toEqual({
            flags: { gpx: false, video: false, microphone: false, richText: true },
            richTextEditor: null,
        });
    });

    it('keeps the defaults when the host cannot answer a flag, and passes the rich-text editor on', () => {
        const editor = { name: 'tiptap' };
        const options = customQuestionOptions(
            api(() => {
                throw new Error('flags not loaded');
            }, editor),
        );

        expect(options.flags).toEqual({ gpx: false, video: false, microphone: false, richText: true });
        expect(options.richTextEditor).toBe(editor);
    });
});
