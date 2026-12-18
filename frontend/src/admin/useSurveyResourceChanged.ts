/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Stored survey changes arrive as `res:surveyjs_survey:<id>` on the host
 * stream's `changed` event. Designer and Answers keep local state, so they
 * refetch when that tag names the open survey. The plugin's `sync` map
 * covers host React Query keys.
 */
import { useEffect, useRef } from 'react';
import {
    getMobileHostServices,
    getWebHostServices,
    pluginTopicPath,
    type IHostRealtime,
} from '@tpfwb/shared/plugin-sdk';

const PLUGIN_ID = 'tpfwb-pl-survey_js';

export function surveyResourceTag(surveyId: number): string {
    return `res:surveyjs_survey:${surveyId}`;
}

export function tagsTouchSurvey(tags: unknown, surveyId: number): boolean {
    if (!Array.isArray(tags)) {
        return false;
    }
    const tag = surveyResourceTag(surveyId);
    return tags.some((item) => item === tag);
}

function hostRealtime(): IHostRealtime | null {
    const web = getWebHostServices();
    if (web?.realtime) {
        return web.realtime;
    }
    const mobile = getMobileHostServices();
    if (mobile?.realtime) {
        return mobile.realtime;
    }
    return null;
}

export function useSurveyResourceChanged(
    surveyId: number,
    topic: string,
    enabled: boolean,
    onChanged: () => void,
): void {
    const onChangedRef = useRef(onChanged);
    onChangedRef.current = onChanged;

    useEffect(() => {
        if (!enabled) {
            return undefined;
        }
        const realtime = hostRealtime();
        if (realtime === null) {
            return undefined;
        }
        const topicPath = pluginTopicPath(PLUGIN_ID, topic, { surveyId: String(surveyId) });
        return realtime.subscribe(topicPath, 'changed', (data) => {
            const tags = data !== null && typeof data === 'object' ? (data as { tags?: unknown }).tags : undefined;
            if (tagsTouchSurvey(tags, surveyId)) {
                onChangedRef.current();
            }
        });
    }, [enabled, surveyId, topic]);
}
