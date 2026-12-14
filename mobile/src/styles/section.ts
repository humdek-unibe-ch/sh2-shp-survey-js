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

import { sectionText } from '../runtime/lifecycle';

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
export interface ISectionTexts {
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

/**
 * The texts the shell posts to the WebView (`INIT`): the section's, with the
 * frame texts it leaves empty filled from the plugin's texts, plus the
 * runtime's own messages. The WebView keeps no English of its own.
 */
export interface ISurveyTexts extends ISectionTexts {
    appNotReady: string;
    uploadFailed: string;
    notDisplayed: string;
    submitFailedText: string;
    loadingLabel: string;
    sendingLabel: string;
    sessionExpiredReopen: string;
}

/** The host prefixes nothing on mobile: a plugin names its texts in full. */
export const TEXT_KEY_PREFIX = 'tpfwb-pl-survey_js.';

/**
 * The English default of each mobile text in `plugin.json` `texts` (kept equal
 * by `__tests__/surveyTexts.test.ts`), shown by an app without `host.text`.
 */
export const MOBILE_TEXT_DEFAULTS = {
    'mobile.unavailable': 'Survey unavailable',
    'mobile.submit_failed_title': 'Your answers could not be sent',
    'mobile.submit_failed_text': 'Please try again later.',
    'mobile.started_elsewhere':
        'This survey was already started on another device or by someone else. To continue, open it where it was started.',
    'mobile.not_displayed': 'The survey could not be displayed.',
    'mobile.loading': 'Loading',
    'mobile.sending': 'Sending',
    'mobile.app_not_ready': 'The app is not ready.',
    'mobile.upload_failed': 'The file could not be uploaded.',
    'mobile.submission_failed': 'Submission failed.',
    'mobile.session_expired': 'Your session has expired. Please sign in again to continue.',
    'mobile.session_expired_reopen': 'Your session has expired. Please reopen this page to continue.',
    'mobile.retry': 'Retry',
    'mobile.survey_missing': 'The SurveyJS section is missing a selected survey.',
    'mobile.needs_page': 'SurveyJS needs the typed page from the host (id, locale, colour scheme).',
    'mobile.needs_newer_app': 'SurveyJS needs a newer TPF Workbench mobile app. Please update the app to take this survey.',
    'mobile.needs_navigation': 'SurveyJS needs host navigation (update the TPF Workbench mobile app).',
    'mobile.needs_navigation_to':
        'SurveyJS needs host navigation to open "{{target}}". Please update the TPF Workbench mobile app.',
    'mobile.needs_ui_adapters': 'SurveyJS needs the app UI adapters (update the TPF Workbench mobile app).',
    'mobile.needs_permissions': 'SurveyJS needs host permission requests (update the TPF Workbench mobile app).',
    'mobile.needs_uploads': 'SurveyJS needs host file uploads (update the TPF Workbench mobile app).',
    'mobile.needs_storage': 'SurveyJS needs plugin storage on the device (update the TPF Workbench mobile app).',
} as const;

export type TMobileTextKey = keyof typeof MOBILE_TEXT_DEFAULTS;

/** The part of the mobile host services that reads texts (optional: an older app has none). */
export interface ITextHost {
    text?(key: string, params?: Readonly<Record<string, string | number>>): string;
}

/**
 * One of the plugin's mobile texts in the participant's language. The host
 * answers an unknown key with the key itself; then, and without `host.text`,
 * the English default is shown.
 */
export function hostText(
    host: ITextHost | null,
    key: TMobileTextKey,
    params?: Readonly<Record<string, string | number>>,
): string {
    const fullKey = TEXT_KEY_PREFIX + key;
    const value = typeof host?.text === 'function' ? host.text(fullKey, params) : '';
    if (typeof value === 'string' && value !== '' && value !== fullKey) return value;
    const english: string = MOBILE_TEXT_DEFAULTS[key];
    if (params === undefined) return english;
    return english.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (match, name: string) =>
        name in params ? String(params[name]) : match,
    );
}

/** A section text, or null when the editor left it empty (markup only). */
function ownText(value: string | null): string | null {
    return sectionText(value) === null ? null : value;
}

/** The `texts` of `INIT`: a section text still wins; an empty frame text is the plugin's text. */
export function buildSurveyTexts(section: ISectionLike | undefined, host: ITextHost | null): ISurveyTexts {
    const own = buildTextsFromSection(section);
    const text = (key: TMobileTextKey): string => hostText(host, key);
    return {
        ...own,
        errorTitle: ownText(own.errorTitle) ?? text('mobile.submit_failed_title'),
        startedElsewhere: ownText(own.startedElsewhere) ?? text('mobile.started_elsewhere'),
        loadError: ownText(own.loadError) ?? text('mobile.unavailable'),
        retry: ownText(own.retry) ?? text('mobile.retry'),
        sessionExpired: ownText(own.sessionExpired) ?? text('mobile.session_expired'),
        appNotReady: text('mobile.app_not_ready'),
        uploadFailed: text('mobile.upload_failed'),
        notDisplayed: text('mobile.not_displayed'),
        submitFailedText: text('mobile.submit_failed_text'),
        loadingLabel: text('mobile.loading'),
        sendingLabel: text('mobile.sending'),
        sessionExpiredReopen: text('mobile.session_expired_reopen'),
    };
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

export function buildTextsFromSection(section?: ISectionLike): ISectionTexts {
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
