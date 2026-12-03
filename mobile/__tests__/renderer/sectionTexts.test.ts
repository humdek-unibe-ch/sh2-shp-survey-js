/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The mobile runtime reads only the survey key and the participant texts
 * from the section; every setting comes from the server (`runtimeConfig`).
 * The texts are the same fields the web runtime reads, and an empty one
 * shows nothing.
 */

import { describe, expect, it } from 'vitest';

import { newResponseId, sectionText } from '../../src/runtime/lifecycle';
import { buildTextsFromSection, extractFieldString, extractSurveyId } from '../../src/styles/section';

describe('buildTextsFromSection', () => {
    it('reads every participant text from the same fields as the web runtime', () => {
        const texts = buildTextsFromSection({
            id: 1,
            fields: {
                label_loading: 'Loading',
                label_login_required: 'Please sign in',
                label_survey_not_active: 'Closed now',
                label_survey_done: 'Already done',
                label_survey_timeout: 'Time is up',
                label_submitting: 'Sending',
                alert_success_title: 'Thanks',
                alert_success: 'Saved',
                alert_error_title: 'Oops',
                alert_error: 'Try again',
                btn_new_response_label: { content: ' Answer again ' },
                label_load_error: 'Could not load',
                btn_retry_label: 'Again',
                label_session_expired: 'Signed out',
                label_started_elsewhere: 'Started elsewhere',
                label_app_update_required: 'Update the app',
            },
        });
        expect(texts).toEqual({
            loading: 'Loading',
            loginRequired: 'Please sign in',
            notActive: 'Closed now',
            done: 'Already done',
            timeout: 'Time is up',
            submitting: 'Sending',
            successTitle: 'Thanks',
            success: 'Saved',
            errorTitle: 'Oops',
            error: 'Try again',
            newResponse: 'Answer again',
            loadError: 'Could not load',
            retry: 'Again',
            sessionExpired: 'Signed out',
            startedElsewhere: 'Started elsewhere',
            appUpdateRequired: 'Update the app',
        });
    });

    it('leaves an empty field as null, so nothing is shown for it', () => {
        const texts = buildTextsFromSection({ id: 2, fields: { label_survey_done: '   ' } });
        expect(texts.done).toBeNull();
        expect(texts.success).toBeNull();
        expect(extractFieldString({ fields: { x: '' } }, 'x')).toBeNull();
    });
});

describe('extractSurveyId', () => {
    it('reads the survey-js field (string + { content } shapes) and nulls blanks', () => {
        expect(extractSurveyId({ id: 1, fields: { survey_id: '42' } })).toBe('42');
        expect(extractSurveyId({ id: 1, fields: { survey_id: '42', survey_js: 'SV_OLD' } })).toBe('42');
        expect(extractSurveyId({ id: 1, fields: { survey_js: 'survey-42' } })).toBe('survey-42');
        // A page published before the rename still names the old field.
        expect(extractSurveyId({ id: 1, fields: { 'survey-js': 'survey-41' } })).toBe('survey-41');
        expect(extractSurveyId({ id: 1, fields: { 'survey-js': { content: '  s-7  ' } } })).toBe('s-7');
        expect(extractSurveyId({ id: 1, fields: { 'survey-js': '   ' } })).toBeNull();
        expect(extractSurveyId({ id: 1 })).toBeNull();
    });
});

describe('sectionText', () => {
    it('shows editor HTML as plain text and treats empty editor output as not set', () => {
        expect(sectionText('<p>Already <strong>done</strong></p>')).toBe('Already done');
        expect(sectionText('<p>&nbsp;</p>')).toBeNull();
        expect(sectionText('<p></p>')).toBeNull();
        expect(sectionText(null)).toBeNull();
    });

    it('drops markup it cannot show, so no script reaches the page as text or code', () => {
        expect(sectionText('Hi <img src=x onerror="alert(1)">there')).toBe('Hi there');
    });
});

describe('newResponseId', () => {
    it('produces a unique R_-prefixed id', () => {
        const a = newResponseId();
        const b = newResponseId();
        expect(a).toMatch(/^R_[0-9A-F]{16}$/);
        expect(a).not.toBe(b);
    });
});
