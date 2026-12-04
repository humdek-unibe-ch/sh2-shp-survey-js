/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * SurveyJS WebView runtime controller.
 *
 * This is the DOM-free brain of the isolated WebView runtime: given a
 * `survey-core` model, the section's settings the server returned
 * (`runtimeConfig`) and the typed bridge `post`, it owns the survey
 * lifecycle WITHOUT touching the network. It emits intents
 * (`SAVE_PROGRESS` / `DISCARD_PROGRESS` / `SUBMIT_SURVEY` /
 * `REQUEST_REDIRECT`) and reacts to the results the native host returns
 * (`SUBMIT_RESULT` / `SESSION_EXPIRED` / `PROGRESS_SAVED` / `SET_LOCALE`).
 * It follows the web runtime (`frontend/src/runtime/SurveyRuntime.tsx`):
 * progress is saved on page change and every `autoSaveIntervalSeconds`,
 * the time limit ends the run, and both stop once the answers are sent.
 *
 * Keeping it framework- and DOM-free means the unit test drives a REAL
 * `survey-core` model (fill -> validate -> complete) headlessly in Node and
 * asserts the controller emits `SUBMIT_SURVEY` (never a `fetch`).
 */

import { REASON_STARTED_ELSEWHERE } from '../api/reasons';
import type { IRuntimeConfig } from '../api/surveys';
import type { THostToWebviewMessage, TWebviewToHostMessage } from '../bridge/messages';
import { BRIDGE_SOURCE } from '../bridge/messages';
import { newResponseId } from './lifecycle';

export type TRuntimeLifecycle =
    | 'booting'
    | 'loading'
    | 'ready'
    | 'submitting'
    | 'submitted'
    | 'submit-failed'
    | 'locked'
    | 'started-elsewhere'
    | 'not-active'
    | 'timed-out'
    | 'session-expired'
    | 'error';

export interface IRuntimeLifecycleDetail {
    message?: string;
    submittedAt?: string;
}

/** The slice of the `survey-core` `Model` the controller depends on. */
export interface ISurveyModelLike {
    data: Record<string, unknown>;
    currentPageNo: number;
    locale: string;
    onCurrentPageChanged: { add(cb: () => void): void };
    onComplete: { add(cb: (sender: ISurveyModelLike) => void): void };
}

export interface IControllerOptions {
    config: IRuntimeConfig;
    post: (msg: TWebviewToHostMessage) => void;
    onLifecycle: (lifecycle: TRuntimeLifecycle, detail?: IRuntimeLifecycleDetail) => void;
    /** Response id restored from a server draft, if any. */
    initialResponseId?: string | null;
}

export interface ISurveyRuntimeController {
    attachModel(model: ISurveyModelLike): void;
    handleHostMessage(msg: THostToWebviewMessage): void;
    getResponseId(): string | null;
    /** The response id, made on first use (an upload before the first save needs it too). */
    ensureResponseId(): string;
    getLifecycle(): TRuntimeLifecycle;
    /** Stops the autosave and the time limit (a new response, or the page goes away). */
    dispose(): void;
}

/** True for an absolute URL with a scheme (`https://`, `mailto:`-style schemes). */
export function isExternalRedirect(target: string): boolean {
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(target);
}

export function createSurveyRuntimeController(options: IControllerOptions): ISurveyRuntimeController {
    const { config, post, onLifecycle } = options;
    let responseId: string | null = options.initialResponseId ?? null;
    let lifecycle: TRuntimeLifecycle = 'booting';
    let model: ISurveyModelLike | null = null;
    let autosaveTimer: ReturnType<typeof setInterval> | null = null;
    let timeoutTimer: ReturnType<typeof setTimeout> | null = null;

    function setLifecycle(next: TRuntimeLifecycle, detail?: IRuntimeLifecycleDetail): void {
        lifecycle = next;
        onLifecycle(next, detail);
    }

    function ensureResponseId(): string {
        if (responseId === null) responseId = newResponseId();
        return responseId;
    }

    function stopTimers(): void {
        if (autosaveTimer !== null) clearInterval(autosaveTimer);
        if (timeoutTimer !== null) clearTimeout(timeoutTimer);
        autosaveTimer = null;
        timeoutTimer = null;
    }

    function saveProgress(survey: ISurveyModelLike): void {
        post({
            source: BRIDGE_SOURCE,
            type: 'SAVE_PROGRESS',
            responseId: ensureResponseId(),
            pageNo: survey.currentPageNo,
            data: survey.data,
            locale: survey.locale,
        });
    }

    function attachModel(nextModel: ISurveyModelLike): void {
        model = nextModel;

        nextModel.onCurrentPageChanged.add(() => saveProgress(nextModel));

        nextModel.onComplete.add((sender) => {
            setLifecycle('submitting');
            const id = ensureResponseId();
            post({
                source: BRIDGE_SOURCE,
                type: 'SUBMIT_SURVEY',
                responseId: id,
                data: sender.data,
                submission: {
                    responseId: id,
                    editMode: false,
                    progress: { pageNo: sender.currentPageNo, locale: sender.locale },
                },
            });
        });

        if (config.autoSaveIntervalSeconds > 0) {
            autosaveTimer = setInterval(() => saveProgress(nextModel), config.autoSaveIntervalSeconds * 1000);
        }
        if (config.timeoutMinutes > 0) {
            timeoutTimer = setTimeout(() => {
                if (lifecycle !== 'ready') return;
                stopTimers();
                setLifecycle('timed-out');
                if (responseId !== null) {
                    post({ source: BRIDGE_SOURCE, type: 'DISCARD_PROGRESS', responseId });
                }
            }, config.timeoutMinutes * 60 * 1000);
        }

        setLifecycle('ready');
    }

    function handleSubmitResult(msg: Extract<THostToWebviewMessage, { type: 'SUBMIT_RESULT' }>): void {
        if (msg.ok) {
            // Answered: no more autosaves, and the time limit no longer applies.
            stopTimers();
            responseId = msg.responseId;
            // Right after a submit the success message shows, also with once per
            // user; the "done" text is for coming back.
            setLifecycle('submitted', { submittedAt: msg.submittedAt });
            if (config.redirectAtEnd) {
                post({
                    source: BRIDGE_SOURCE,
                    type: 'REQUEST_REDIRECT',
                    target: config.redirectAtEnd,
                    external: isExternalRedirect(config.redirectAtEnd),
                });
            }
            return;
        }
        if (msg.reason === REASON_STARTED_ELSEWHERE) {
            stopTimers();
            setLifecycle('started-elsewhere');
            return;
        }
        if (msg.reason === 'not_active') {
            stopTimers();
            setLifecycle('not-active');
            return;
        }
        if (msg.reason === 'already_submitted_once' || msg.reason === 'already_submitted_in_window') {
            stopTimers();
            setLifecycle('locked');
            return;
        }
        setLifecycle('submit-failed', { message: msg.message });
    }

    function handleHostMessage(msg: THostToWebviewMessage): void {
        switch (msg.type) {
            case 'SUBMIT_RESULT':
                handleSubmitResult(msg);
                return;
            case 'SESSION_EXPIRED':
                stopTimers();
                setLifecycle('session-expired');
                return;
            case 'PROGRESS_SAVED':
                if (msg.reason === REASON_STARTED_ELSEWHERE) {
                    stopTimers();
                    setLifecycle('started-elsewhere');
                    return;
                }
                if (msg.responseId) responseId = msg.responseId;
                return;
            case 'SET_LOCALE':
                if (model) model.locale = msg.locale;
                return;
            default:
                // INIT / SURVEY_LOADED are consumed by the React app (it builds
                // the model); the controller ignores them.
                return;
        }
    }

    return {
        attachModel,
        handleHostMessage,
        getResponseId: () => responseId,
        ensureResponseId,
        getLifecycle: () => lifecycle,
        dispose: stopTimers,
    };
}
