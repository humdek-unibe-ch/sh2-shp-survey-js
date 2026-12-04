/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * WebView runtime controller lifecycle test — driven by the REAL `survey-core`
 * model (headless, no DOM), so it certifies actual SurveyJS behaviour rather
 * than a mock.
 *
 * The controller is the brain of the isolated WebView runtime. With the
 * section's settings the server returned (`runtimeConfig`) it must:
 *   - gate completion on validation (invalid -> no submit intent),
 *   - on completion EMIT a `SUBMIT_SURVEY` intent (never call the backend)
 *     that says which response it is and sends no limits,
 *   - save progress on page change and every `autoSaveIntervalSeconds`,
 *   - end the run when the time limit runs out and drop its progress,
 *   - after a successful submit stop both timers and show the success step,
 *     also with once per user,
 *   - react to refusals (already answered, closed) and session expiry.
 *
 * `crypto.getRandomValues` is provided by Node's global `crypto`; survey-core's
 * focus-on-error path needs a DOM, so the test validates explicitly and uses
 * `doComplete()` to fire completion the same way the WebView "Complete" button
 * does after a successful validation.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Model, settings } from 'survey-core';

import type { IRuntimeConfig } from '../../src/api/surveys';
import { createSurveyRuntimeController, type TRuntimeLifecycle } from '../../src/runtime/controller';
import { COMMENT_SUFFIX } from '../../src/runtime/lifecycle';
import { BRIDGE_SOURCE, type TWebviewToHostMessage } from '../../src/bridge/messages';

const BASE_CONFIG: IRuntimeConfig = {
    restartOnRefresh: false,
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
};

const ONE_PAGE = { pages: [{ name: 'p1', elements: [{ type: 'text', name: 'q1', isRequired: true }] }] };

function setup(configOverrides: Partial<IRuntimeConfig> = {}, definition: object = ONE_PAGE) {
    const posts: TWebviewToHostMessage[] = [];
    const lifecycles: TRuntimeLifecycle[] = [];
    const controller = createSurveyRuntimeController({
        config: { ...BASE_CONFIG, ...configOverrides },
        post: (msg) => posts.push(msg),
        onLifecycle: (lc) => lifecycles.push(lc),
    });
    const model = new Model(definition);
    return { posts, lifecycles, controller, model };
}

function succeed(controller: ReturnType<typeof setup>['controller'], responseId = 'R_SERVER'): void {
    controller.handleHostMessage({
        source: BRIDGE_SOURCE,
        type: 'SUBMIT_RESULT',
        ok: true,
        responseId,
        submittedAt: '2026-06-24T10:00:00Z',
    });
}

describe('SurveyJS WebView controller — completion', () => {
    it('does not emit a submit intent while the survey is invalid', () => {
        const { controller, model, posts } = setup();
        controller.attachModel(model);
        expect(model.validate()).toBe(false); // required q1 empty
        expect(posts.find((m) => m.type === 'SUBMIT_SURVEY')).toBeUndefined();
    });

    it('emits SUBMIT_SURVEY with the response it is and no limits, once valid + completed', () => {
        const { controller, model, posts, lifecycles } = setup({ oncePerUser: true });
        controller.attachModel(model);
        model.data = { q1: 'hello' };
        expect(model.validate()).toBe(true);
        model.doComplete();

        const submit = posts.find((m) => m.type === 'SUBMIT_SURVEY');
        expect(submit).toBeDefined();
        if (submit && submit.type === 'SUBMIT_SURVEY') {
            expect(submit.source).toBe(BRIDGE_SOURCE);
            expect(submit.data).toEqual({ q1: 'hello' });
            expect(submit.responseId).toMatch(/^R_/);
            expect(submit.submission).toEqual({
                responseId: submit.responseId,
                editMode: false,
                progress: { pageNo: 0, locale: model.locale },
            });
            expect(submit.submission).not.toHaveProperty('oncePerUser');
        }
        expect(lifecycles).toContain('submitting');
    });

    it('shows the success step after a submit, also with once per user', () => {
        const { controller, model } = setup({ oncePerUser: true });
        controller.attachModel(model);
        succeed(controller);
        expect(controller.getLifecycle()).toBe('submitted');
        expect(controller.getResponseId()).toBe('R_SERVER');
    });

    it('emits REQUEST_REDIRECT after submit when the section redirects at the end', () => {
        const internal = setup({ redirectAtEnd: '/thank-you' });
        internal.controller.attachModel(internal.model);
        succeed(internal.controller);
        const redirect = internal.posts.find((m) => m.type === 'REQUEST_REDIRECT');
        expect(redirect && redirect.type === 'REQUEST_REDIRECT' ? [redirect.target, redirect.external] : null).toEqual([
            '/thank-you',
            false,
        ]);

        const external = setup({ redirectAtEnd: 'https://example.com/done' });
        external.controller.attachModel(external.model);
        succeed(external.controller);
        const ext = external.posts.find((m) => m.type === 'REQUEST_REDIRECT');
        expect(ext && ext.type === 'REQUEST_REDIRECT' ? ext.external : null).toBe(true);
    });

    it('locks on an already-answered refusal, closes on not_active, and shows the error step otherwise', () => {
        const refuse = (reason: string): TRuntimeLifecycle => {
            const { controller, model } = setup();
            controller.attachModel(model);
            controller.handleHostMessage({ source: BRIDGE_SOURCE, type: 'SUBMIT_RESULT', ok: false, reason, message: 'no' });
            return controller.getLifecycle();
        };
        expect(refuse('already_submitted_once')).toBe('locked');
        expect(refuse('already_submitted_in_window')).toBe('locked');
        expect(refuse('not_active')).toBe('not-active');
        expect(refuse('response_started_elsewhere')).toBe('started-elsewhere');
        expect(refuse('server_error')).toBe('submit-failed');
    });

    it('stops when a progress save finds the response was started elsewhere', () => {
        const { controller, model } = setup();
        controller.attachModel(model);
        controller.handleHostMessage({ source: BRIDGE_SOURCE, type: 'PROGRESS_SAVED', ok: false, reason: 'response_started_elsewhere' });
        expect(controller.getLifecycle()).toBe('started-elsewhere');
    });

    it('surfaces session expiry', () => {
        const { controller, model } = setup();
        controller.attachModel(model);
        controller.handleHostMessage({ source: BRIDGE_SOURCE, type: 'SESSION_EXPIRED' });
        expect(controller.getLifecycle()).toBe('session-expired');
    });
});

describe('SurveyJS WebView controller — progress and time limit', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('emits SAVE_PROGRESS with an ensured response id on page change', () => {
        const twoPage = {
            pages: [
                { name: 'p1', elements: [{ type: 'text', name: 'q1', isRequired: true }] },
                { name: 'p2', elements: [{ type: 'text', name: 'q2' }] },
            ],
        };
        const { controller, model, posts } = setup({}, twoPage);
        controller.attachModel(model);
        model.data = { q1: 'a' };
        (model as unknown as { focusOnFirstError: boolean }).focusOnFirstError = false;
        model.nextPage();

        const save = posts.find((m) => m.type === 'SAVE_PROGRESS');
        expect(save && save.type === 'SAVE_PROGRESS' ? [save.pageNo, save.data] : null).toEqual([1, { q1: 'a' }]);
        expect(save && save.type === 'SAVE_PROGRESS' ? save.responseId : '').toMatch(/^R_/);
    });

    it('saves progress every autosave interval and stops once the answers are sent', () => {
        const { controller, model, posts } = setup({ autoSaveIntervalSeconds: 10 });
        controller.attachModel(model);
        model.data = { q1: 'a' };

        vi.advanceTimersByTime(25_000);
        expect(posts.filter((m) => m.type === 'SAVE_PROGRESS')).toHaveLength(2);

        succeed(controller);
        vi.advanceTimersByTime(60_000);
        expect(posts.filter((m) => m.type === 'SAVE_PROGRESS')).toHaveLength(2);
    });

    it('ends the run when the time limit runs out and drops its progress', () => {
        const { controller, model, posts } = setup({ timeoutMinutes: 1, autoSaveIntervalSeconds: 10 });
        controller.attachModel(model);
        vi.advanceTimersByTime(60_000);

        expect(controller.getLifecycle()).toBe('timed-out');
        const discard = posts.find((m) => m.type === 'DISCARD_PROGRESS');
        expect(discard && discard.type === 'DISCARD_PROGRESS' ? discard.responseId : '').toMatch(/^R_/);
        const saves = posts.filter((m) => m.type === 'SAVE_PROGRESS').length;
        vi.advanceTimersByTime(60_000);
        expect(posts.filter((m) => m.type === 'SAVE_PROGRESS')).toHaveLength(saves);
    });

    it('keeps the thank-you step when the time limit passes after a submit', () => {
        const { controller, model } = setup({ timeoutMinutes: 1 });
        controller.attachModel(model);
        succeed(controller);
        vi.advanceTimersByTime(120_000);
        expect(controller.getLifecycle()).toBe('submitted');
    });

    it('stops its timers when disposed (a new response replaces it)', () => {
        const { controller, model, posts } = setup({ autoSaveIntervalSeconds: 5 });
        controller.attachModel(model);
        controller.dispose();
        vi.advanceTimersByTime(30_000);
        expect(posts.filter((m) => m.type === 'SAVE_PROGRESS')).toHaveLength(0);
    });
});

describe('SurveyJS comment suffix', () => {
    it('keeps an "Other" comment under a key the core data table accepts', () => {
        const previous = settings.commentSuffix;
        settings.commentSuffix = COMMENT_SUFFIX;
        try {
            const model = new Model({
                elements: [{ type: 'radiogroup', name: 'colour', choices: ['red'], showOtherItem: true }],
            });
            model.setValue('colour', 'other');
            model.getQuestionByName('colour').comment = 'teal';
            expect(model.data).toEqual({ colour: 'other', colour_Comment: 'teal' });
        } finally {
            settings.commentSuffix = previous;
        }
    });
});
