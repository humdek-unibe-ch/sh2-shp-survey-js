/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Section-field extraction for the mobile SurveyJS runtime.
 *
 * The server reads every setting from the stored section and returns it as
 * `runtimeConfig` (rule 7.7), so the client reads only two things here: the
 * selected survey (`survey_id`; `survey_js` / `survey-js`, holding its key, in
 * pages published before 0.4.0; the server takes either) and the texts the
 * participant sees, the same fields the web runtime reads
 * (`frontend/src/runtime/SurveyRuntime.tsx`).
 */

export interface ISectionLike {
    id?: number;
    fields?: Record<string, unknown>;
    style_name?: string;
    [key: string]: unknown;
}

/** The selected survey: its id, or its key in a page published before 0.4.0. */
export function extractSurveyId(section: ISectionLike | undefined): string | null {
    return extractFieldString(section, 'survey_id')
        ?? extractFieldString(section, 'survey_js')
        ?? extractFieldString(section, 'survey-js');
}

/** The section's texts for each step; an empty field shows nothing (the error texts have a default). */
export interface ISurveyTexts {
    loading: string | null;
    loginRequired: string | null;
    notActive: string | null;
    done: string | null;
    timeout: string | null;
    submitting: string | null;
    successTitle: string | null;
    success: string | null;
    errorTitle: string | null;
    error: string | null;
    newResponse: string | null;
    /** The link's response was started elsewhere: the English default when empty. */
    startedElsewhere: string | null;
    /** Load error title, Retry button, expired sign-in and too-old app: the English default when empty. */
    loadError: string | null;
    retry: string | null;
    sessionExpired: string | null;
    appUpdateRequired: string | null;
}

export function extractFieldString(section: ISectionLike | undefined, key: string): string | null {
    const value = section?.fields?.[key] ?? section?.[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    if (
        value &&
        typeof value === 'object' &&
        'content' in (value as Record<string, unknown>) &&
        (typeof (value as { content?: unknown }).content === 'string' ||
            typeof (value as { content?: unknown }).content === 'number')
    ) {
        const content = (value as { content: string | number }).content;
        return String(content).trim() || null;
    }
    return null;
}

export function buildTextsFromSection(section?: ISectionLike): ISurveyTexts {
    const text = (key: string): string | null => extractFieldString(section, key);
    return {
        loading: text('label_loading'),
        loginRequired: text('label_login_required'),
        notActive: text('label_survey_not_active'),
        done: text('label_survey_done'),
        timeout: text('label_survey_timeout'),
        submitting: text('label_submitting'),
        successTitle: text('alert_success_title'),
        success: text('alert_success'),
        errorTitle: text('alert_error_title'),
        error: text('alert_error'),
        newResponse: text('btn_new_response_label'),
        loadError: text('label_load_error'),
        startedElsewhere: text('label_started_elsewhere'),
        retry: text('btn_retry_label'),
        sessionExpired: text('label_session_expired'),
        appUpdateRequired: text('label_app_update_required'),
    };
}
