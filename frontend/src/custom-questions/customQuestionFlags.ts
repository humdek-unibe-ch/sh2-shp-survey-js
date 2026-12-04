/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * What `registerCustomQuestions` needs in the admin screens that draw the
 * survey's questions (designer, response view, Answers tab, the runtime): the host's
 * feature flags and the rich-text editor. A flag the host does not answer
 * keeps its default.
 */

import type { IPluginApi } from '@selfhelp/shared/plugin-sdk';

import type { IRegisterOptions } from './register';

export function customQuestionOptions(pluginApi: IPluginApi | null): IRegisterOptions {
    const flag = (key: string, fallback: boolean): boolean => {
        try {
            return pluginApi?.isFeatureEnabled(key) ?? fallback;
        } catch {
            return fallback;
        }
    };
    return {
        flags: { gpx: flag('gpx', false), video: flag('video', false), microphone: flag('microphone', false), richText: flag('rich-text', true) },
        richTextEditor: pluginApi?.richTextEditor ?? null,
    };
}
