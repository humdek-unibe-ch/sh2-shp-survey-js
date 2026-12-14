/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Typed postMessage contract between the isolated SurveyJS WebView runtime
 * and the native RN shell (host).
 *
 * Security model (enforced by both sides):
 *   - Every message carries `source: 'tpfwb-surveyjs'` and a known `type`.
 *   - The receiver runs the matching type guard and DROPS anything that does
 *     not match the expected shape (no `eval`, no trusting arbitrary data).
 *   - The WebView NEVER receives the access token and NEVER performs a
 *     backend call: it emits *intents* (`LOAD_SURVEY` / `SAVE_PROGRESS` /
 *     `DISCARD_PROGRESS` / `SUBMIT_SURVEY` / `UPLOAD_FILE`) and consumes *results* the native host returns after
 *     performing the authenticated request via the host-services bridge.
 *   - Only the native host asks the system for the microphone or camera
 *     (`REQUEST_PERMISSION`), through the app's host services (rule 7.13).
 *
 * This module is framework-free so it can be imported by the WebView runtime
 * bundle, the RN shell, and the contract tests alike.
 */

import type {
    IPublishedRuntimeState,
    IRuntimeConfig,
    ISubmissionPayload,
} from '../api/surveys';
import type { ISurveyTexts } from '../styles/section';

/** Protocol tag stamped on every message in both directions. */
export const BRIDGE_SOURCE = 'tpfwb-surveyjs' as const;

/** Bumped when the message contract changes in a breaking way. */
export const BRIDGE_PROTOCOL_VERSION = 3 as const;

/* ------------------------------------------------------------------ *
 * WebView -> Host (intents + UI signals)
 * ------------------------------------------------------------------ */

export type TWebviewToHostType =
    | 'READY'
    | 'LOAD_SURVEY'
    | 'SAVE_PROGRESS'
    | 'DISCARD_PROGRESS'
    | 'SUBMIT_SURVEY'
    | 'RESIZE'
    | 'REQUEST_REDIRECT'
    | 'UPLOAD_FILE'
    | 'REQUEST_PERMISSION'
    | 'OPEN_APP_SETTINGS'
    | 'RUNTIME_ERROR'
    | 'UNSUPPORTED';

interface IBridgeEnvelope<TType extends string> {
    source: typeof BRIDGE_SOURCE;
    type: TType;
}

/** Runtime has booted and is ready to receive `INIT`. */
export interface IReadyMessage extends IBridgeEnvelope<'READY'> {
    protocolVersion: number;
}

/** Runtime asks the host to load the published survey definition. */
export interface ILoadSurveyMessage extends IBridgeEnvelope<'LOAD_SURVEY'> {
    surveyKey: string;
}

/** Runtime asks the host to persist per-page progress (draft). */
export interface ISaveProgressMessage extends IBridgeEnvelope<'SAVE_PROGRESS'> {
    responseId: string;
    pageNo: number;
    data: Record<string, unknown>;
    locale?: string;
}

/** Runtime asks the host to drop a response's saved progress (time limit ran out). */
export interface IDiscardProgressMessage extends IBridgeEnvelope<'DISCARD_PROGRESS'> {
    responseId: string;
}

/** Runtime asks the host to submit the completed survey. */
export interface ISubmitSurveyMessage extends IBridgeEnvelope<'SUBMIT_SURVEY'> {
    responseId: string | null;
    data: Record<string, unknown>;
    submission: ISubmissionPayload;
}

/** Runtime reports its measured content height (native sizing). */
export interface IResizeMessage extends IBridgeEnvelope<'RESIZE'> {
    height: number;
}

/** Runtime asks the host to redirect after completion. */
export interface IRequestRedirectMessage extends IBridgeEnvelope<'REQUEST_REDIRECT'> {
    target: string;
    external: boolean;
}

/**
 * Runtime asks the host to upload a file answer of a response (the host sends
 * it with `host.upload`). The server takes files only for a saved response,
 * so the host first saves the answers so far (`pageNo`, `data`, `locale`), as
 * the web runtime does. `requestId` pairs it with its `UPLOAD_RESULT`.
 */
export interface IUploadFileMessage extends IBridgeEnvelope<'UPLOAD_FILE'> {
    requestId: string;
    responseId: string;
    pageNo: number;
    data: Record<string, unknown>;
    locale?: string;
    questionName: string;
    name: string;
    mimeType: string;
    /** The file's bytes as base64, without a `data:` prefix. */
    base64: string;
}

/** Runtime asks the host for the microphone or the camera before using it (only the app may ask the system). */
export interface IRequestPermissionMessage extends IBridgeEnvelope<'REQUEST_PERMISSION'> {
    requestId: string;
    kind: TBridgePermission;
}

/** Runtime asks the host to open the app's system settings (a blocked permission). */
export type IOpenAppSettingsMessage = IBridgeEnvelope<'OPEN_APP_SETTINGS'>;

/** Runtime reports an unrecoverable runtime error. */
export interface IRuntimeErrorMessage extends IBridgeEnvelope<'RUNTIME_ERROR'> {
    message: string;
}

/** Runtime reports an unsupported feature (degrades in place, never crashes). */
export interface IUnsupportedMessage extends IBridgeEnvelope<'UNSUPPORTED'> {
    feature: string;
}

export type TWebviewToHostMessage =
    | IReadyMessage
    | ILoadSurveyMessage
    | ISaveProgressMessage
    | IDiscardProgressMessage
    | ISubmitSurveyMessage
    | IResizeMessage
    | IRequestRedirectMessage
    | IUploadFileMessage
    | IRequestPermissionMessage
    | IOpenAppSettingsMessage
    | IRuntimeErrorMessage
    | IUnsupportedMessage;

/** What the runtime may ask the host to request from the system. */
export type TBridgePermission = 'microphone' | 'camera';

/** The host's answer; `unavailable` when this app cannot ask (an older app). */
export type TBridgePermissionState = 'granted' | 'denied' | 'blocked' | 'unavailable';

/** A stored upload: `key` names the file in the answer, `downloadUrl` is a signed link. */
export interface IBridgeUploadedFile {
    key: string;
    filename: string;
    mimeType: string;
    downloadUrl: string;
}

/* ------------------------------------------------------------------ *
 * Host -> WebView (results + inputs; never a raw token)
 * ------------------------------------------------------------------ */

export type THostToWebviewType =
    | 'INIT'
    | 'SURVEY_LOADED'
    | 'PROGRESS_SAVED'
    | 'SUBMIT_RESULT'
    | 'SESSION_EXPIRED'
    | 'SET_LOCALE'
    | 'SET_THEME'
    | 'UPLOAD_RESULT'
    | 'PERMISSION_RESULT';

/** Host bootstraps the runtime (the section's texts + display inputs, no token). */
export interface IInitMessage extends IBridgeEnvelope<'INIT'> {
    surveyKey: string;
    texts: ISurveyTexts;
    /** The app's light or dark mode; null on a host that does not say (light). */
    theme: TColorScheme | null;
    locale: string | null;
    /** The backend the file links point to (`apiBaseUrl()`); null without one. */
    apiBaseUrl: string | null;
    /** The largest file the host uploads; 0 when this app cannot upload. */
    uploadMaxBytes: number;
}

/** Host returns the loaded survey definition, the section's settings, server state + draft. */
export interface ISurveyLoadedMessage extends IBridgeEnvelope<'SURVEY_LOADED'> {
    definition: Record<string, unknown>;
    extraParams: Record<string, string | number | boolean>;
    runtimeConfig: IRuntimeConfig;
    state: IPublishedRuntimeState;
    draft: { responseId: string; pageNo: number; data: Record<string, unknown> } | null;
    /** The link's response was started on another device or by someone else. */
    startedElsewhere?: boolean;
}

/** Host confirms a progress save. */
export interface IProgressSavedMessage extends IBridgeEnvelope<'PROGRESS_SAVED'> {
    ok: boolean;
    responseId?: string;
    reason?: string;
}

/** Host returns the submission outcome. */
export type ISubmitResultMessage = IBridgeEnvelope<'SUBMIT_RESULT'> &
    (
        | { ok: true; responseId: string; submittedAt: string }
        | { ok: false; reason?: string; message: string }
    );

/** Host signals the session could not be refreshed (auth expired). */
export type ISessionExpiredMessage = IBridgeEnvelope<'SESSION_EXPIRED'>;

/** Host pushes a locale change to the runtime. */
export interface ISetLocaleMessage extends IBridgeEnvelope<'SET_LOCALE'> {
    locale: string;
}

/** The app's light or dark mode; the survey follows it. */
export type TColorScheme = 'light' | 'dark';

/** Host pushes a light/dark switch to the runtime. */
export interface ISetThemeMessage extends IBridgeEnvelope<'SET_THEME'> {
    theme: TColorScheme;
}

/** Host returns the outcome of an `UPLOAD_FILE`. */
export type IUploadResultMessage = IBridgeEnvelope<'UPLOAD_RESULT'> & { requestId: string } & (
    | { ok: true; file: IBridgeUploadedFile }
    | { ok: false; message: string }
);

/** Host returns the answer to a `REQUEST_PERMISSION`. */
export interface IPermissionResultMessage extends IBridgeEnvelope<'PERMISSION_RESULT'> {
    requestId: string;
    state: TBridgePermissionState;
}

export type THostToWebviewMessage =
    | IInitMessage
    | ISurveyLoadedMessage
    | IProgressSavedMessage
    | ISubmitResultMessage
    | ISessionExpiredMessage
    | ISetLocaleMessage
    | ISetThemeMessage
    | IUploadResultMessage
    | IPermissionResultMessage;

/* ------------------------------------------------------------------ *
 * Guards — every receiver validates the shape before acting.
 * ------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function hasBridgeEnvelope(value: unknown): value is { source: string; type: string } {
    return (
        isRecord(value) &&
        value.source === BRIDGE_SOURCE &&
        typeof value.type === 'string'
    );
}

const WEBVIEW_TO_HOST_TYPES: ReadonlySet<string> = new Set<TWebviewToHostType>([
    'READY',
    'LOAD_SURVEY',
    'SAVE_PROGRESS',
    'DISCARD_PROGRESS',
    'SUBMIT_SURVEY',
    'RESIZE',
    'REQUEST_REDIRECT',
    'UPLOAD_FILE',
    'REQUEST_PERMISSION',
    'OPEN_APP_SETTINGS',
    'RUNTIME_ERROR',
    'UNSUPPORTED',
]);

const HOST_TO_WEBVIEW_TYPES: ReadonlySet<string> = new Set<THostToWebviewType>([
    'INIT',
    'SURVEY_LOADED',
    'PROGRESS_SAVED',
    'SUBMIT_RESULT',
    'SESSION_EXPIRED',
    'SET_LOCALE',
    'SET_THEME',
    'UPLOAD_RESULT',
    'PERMISSION_RESULT',
]);

const PERMISSIONS: ReadonlySet<string> = new Set<TBridgePermission>(['microphone', 'camera']);
const PERMISSION_STATES: ReadonlySet<string> = new Set<TBridgePermissionState>(['granted', 'denied', 'blocked', 'unavailable']);

function isNonEmptyString(value: unknown): value is string {
    return typeof value === 'string' && value !== '';
}

function isUploadedFile(value: unknown): value is IBridgeUploadedFile {
    return (
        isRecord(value) &&
        isNonEmptyString(value.key) &&
        typeof value.filename === 'string' &&
        typeof value.mimeType === 'string' &&
        typeof value.downloadUrl === 'string'
    );
}

/**
 * Validate a message coming FROM the WebView (the native host calls this).
 * Performs per-type field checks so a malformed/hostile message is dropped.
 */
export function isWebviewToHostMessage(value: unknown): value is TWebviewToHostMessage {
    if (!hasBridgeEnvelope(value) || !WEBVIEW_TO_HOST_TYPES.has(value.type)) return false;
    const msg = value as Record<string, unknown>;
    switch (msg.type) {
        case 'READY':
            return true;
        case 'LOAD_SURVEY':
            return typeof msg.surveyKey === 'string' && msg.surveyKey !== '';
        case 'SAVE_PROGRESS':
            return (
                typeof msg.responseId === 'string' &&
                typeof msg.pageNo === 'number' &&
                isRecord(msg.data)
            );
        case 'DISCARD_PROGRESS':
            return typeof msg.responseId === 'string' && msg.responseId !== '';
        case 'SUBMIT_SURVEY':
            return (
                (msg.responseId === null || typeof msg.responseId === 'string') &&
                isRecord(msg.data) &&
                isRecord(msg.submission)
            );
        case 'RESIZE':
            return typeof msg.height === 'number' && Number.isFinite(msg.height);
        case 'REQUEST_REDIRECT':
            return typeof msg.target === 'string' && typeof msg.external === 'boolean';
        case 'UPLOAD_FILE':
            return (
                isNonEmptyString(msg.requestId) &&
                isNonEmptyString(msg.responseId) &&
                typeof msg.pageNo === 'number' &&
                isRecord(msg.data) &&
                isNonEmptyString(msg.questionName) &&
                isNonEmptyString(msg.name) &&
                typeof msg.mimeType === 'string' &&
                isNonEmptyString(msg.base64)
            );
        case 'REQUEST_PERMISSION':
            return isNonEmptyString(msg.requestId) && typeof msg.kind === 'string' && PERMISSIONS.has(msg.kind);
        case 'OPEN_APP_SETTINGS':
            return true;
        case 'RUNTIME_ERROR':
            return typeof msg.message === 'string';
        case 'UNSUPPORTED':
            return typeof msg.feature === 'string';
        default:
            return false;
    }
}

/**
 * Validate a message coming FROM the host (the WebView runtime calls this).
 */
export function isHostToWebviewMessage(value: unknown): value is THostToWebviewMessage {
    if (!hasBridgeEnvelope(value) || !HOST_TO_WEBVIEW_TYPES.has(value.type)) return false;
    const msg = value as Record<string, unknown>;
    switch (msg.type) {
        case 'INIT':
            return (
                typeof msg.surveyKey === 'string' &&
                isRecord(msg.texts) &&
                (msg.apiBaseUrl === null || typeof msg.apiBaseUrl === 'string') &&
                typeof msg.uploadMaxBytes === 'number'
            );
        case 'SURVEY_LOADED':
            return isRecord(msg.definition) && isRecord(msg.runtimeConfig) && isRecord(msg.state);
        case 'PROGRESS_SAVED':
            return typeof msg.ok === 'boolean';
        case 'SUBMIT_RESULT':
            return typeof msg.ok === 'boolean';
        case 'SESSION_EXPIRED':
            return true;
        case 'SET_LOCALE':
            return typeof msg.locale === 'string';
        case 'SET_THEME':
            return msg.theme === 'light' || msg.theme === 'dark';
        case 'UPLOAD_RESULT':
            return (
                isNonEmptyString(msg.requestId) &&
                (msg.ok === true ? isUploadedFile(msg.file) : msg.ok === false && typeof msg.message === 'string')
            );
        case 'PERMISSION_RESULT':
            return isNonEmptyString(msg.requestId) && typeof msg.state === 'string' && PERMISSION_STATES.has(msg.state);
        default:
            return false;
    }
}
