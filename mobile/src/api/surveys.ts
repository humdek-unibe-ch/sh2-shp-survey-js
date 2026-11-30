/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Public SurveyJS plugin API client for the MOBILE host shell.
 *
 * Unlike the frontend client, the mobile renderer does NOT own authenticated
 * network access: every call goes through the native host-services bridge
 * (`IMobileHostServices.request`), which attaches the bearer token, applies
 * `X-Client-Type: mobile`, and performs the single 401-refresh round-trip
 * host-side. The WebView runtime never sees the token — it emits intents and
 * the shell calls these functions in response.
 *
 * Routes/payloads mirror the frontend client (`frontend/src/api/surveys.ts`)
 * exactly, so a mobile submission stores a real `SurveyRun` identically to web
 * (there is no preview/test branch on the backend).
 *
 * Only the runtime routes the renderer needs are wrapped: hydrate
 * (`published`), progress (`progress`: read, save, discard), uploads
 * (`files`, through `host.upload`) and submit (`submit`). Edit links stay
 * web-only.
 */

import type { IMobileHostServices } from '@selfhelp/shared/plugin-sdk';

/** The section's settings, read by the server from the published section. */
export interface IRuntimeConfig {
    restartOnRefresh: boolean;
    autoSaveIntervalSeconds: number;
    timeoutMinutes: number;
    savePdf: boolean;
    closeModalOnSave: boolean;
    redirectAtEnd: string | null;
    urlParams: boolean;
    oncePerUser: boolean;
    oncePerSchedule: boolean;
    autoSessionKey: boolean;
    keyedRows: boolean;
    labelSurveyDone: string | null;
    labelSurveyNotActive: string | null;
}

/**
 * The section a call is made for. Every public call names it; the server
 * checks the caller may use it and reads every setting from it (rule 7.7).
 */
export interface ISurveySectionRef {
    pageId: number;
    sectionId: number;
}

export interface IPublishedRuntimeState {
    isAuthenticated: boolean;
    /** Who is answering: `user:<id>` or `guest`. */
    viewer: string;
    /** Outside the section's daily window, in the participant's timezone. */
    notActive: boolean;
    lockoutReason: { reason: string; responseId: string; submittedAt: string | null } | null;
    draft: { responseId: string; pageNo: number; lastSavedAt: string | null } | null;
    completedResponseId: string | null;
}

export interface IPublishedSurvey {
    surveyId: string;
    name: string;
    themeCode: string | null;
    revision: number;
    definition: Record<string, unknown>;
    extraParams: Record<string, string | number | boolean>;
    runtimeConfig: IRuntimeConfig;
    state: IPublishedRuntimeState;
}

export interface ISubmitResult {
    recordId: number;
    responseId: string;
    submittedAt: string;
}

/** An upload, stored by the core as a form file of the response; `key` names it in the answer. */
export interface IUploadedFile {
    key: string;
    filename: string;
    mimeType: string;
    downloadUrl: string;
}

export interface IDraftPayload {
    responseId: string;
    pageNo: number;
    payload: Record<string, unknown>;
    lastSavedAt: string | null;
}

/** What the client says about a submit: which response, and where the participant stands. */
export interface ISubmissionPayload {
    responseId?: string;
    editMode?: boolean;
    progress?: Record<string, unknown>;
}

/** Error thrown when a host request fails; carries the lifecycle discriminator. */
export class SurveyHostError extends Error {
    readonly status: number;
    readonly reason?: string;
    readonly sessionExpired: boolean;

    constructor(message: string, status: number, reason?: string, sessionExpired = false) {
        super(message);
        this.name = 'SurveyHostError';
        this.status = status;
        this.reason = reason;
        this.sessionExpired = sessionExpired;
    }
}

const PLUGIN_API_PATH = '/cms-api/v1/plugins/sh2-shp-survey-js';

/**
 * The guest key: a random 128-bit id sent as the `guest_key` query parameter
 * (a custom header would fail the CORS preflight when the shell is
 * cross-origin). It finds a guest's response again; a signed-in participant is
 * found by their account. Like the web keeps it in the browser, the app keeps
 * it on the device ({@link restoreGuestKey}); it is not an auth token.
 */
let guestKey: string | null = null;
let guestKeyRestore: Promise<void> | null = null;

const PLUGIN_ID = 'sh2-shp-survey-js';
const GUEST_KEY_ITEM = 'guest_key';

/**
 * Reads the guest key from the plugin's device storage (host service C29), or
 * stores a new one, once per app run, so a guest finds their unfinished survey
 * again after the app was closed. Without device storage (an older app) the key
 * lives for the run.
 */
export function restoreGuestKey(host: IMobileHostServices): Promise<void> {
    guestKeyRestore ??= (async () => {
        const storage = host.getPluginStorage?.(PLUGIN_ID);
        if (!storage) return;
        try {
            const stored = await storage.getItem(GUEST_KEY_ITEM);
            if (stored !== null && /^[a-f0-9]{32}$/.test(stored)) {
                guestKey = stored;
                return;
            }
            await storage.setItem(GUEST_KEY_ITEM, currentGuestKey());
        } catch {
            // The device store failed: the key lives for this run.
        }
    })();
    return guestKeyRestore;
}

function currentGuestKey(): string {
    if (guestKey === null) {
        const bytes = new Uint8Array(16);
        const cryptoApi = (globalThis as { crypto?: { getRandomValues?: (b: Uint8Array) => Uint8Array } }).crypto;
        if (cryptoApi?.getRandomValues) {
            cryptoApi.getRandomValues(bytes);
        } else {
            for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
        }
        guestKey = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
    return guestKey;
}

function sectionQuery(ref: ISurveySectionRef, extra: Record<string, string | number | boolean> = {}): Record<string, string | number | boolean> {
    return { page_id: ref.pageId, section_id: ref.sectionId, guest_key: currentGuestKey(), ...extra };
}

/** Unwrap a host response into the inner API-envelope `data`, throwing on failure. */
function unwrap<T>(res: {
    ok: boolean;
    status: number;
    data: unknown;
    reason?: string;
    error?: string;
    sessionExpired?: boolean;
}): T {
    if (!res.ok) {
        const reason = res.reason ?? extractReason(res.data);
        throw new SurveyHostError(
            res.error ?? `HTTP ${res.status}`,
            res.status,
            reason,
            res.sessionExpired ?? res.status === 401,
        );
    }
    const body = res.data as { data?: T } | null;
    return (body?.data ?? null) as T;
}

/** A refusal's reason: `data.reason` in the SelfHelp envelope (or a bare `reason`). */
function extractReason(body: unknown): string | undefined {
    if (!body || typeof body !== 'object') return undefined;
    const data = (body as { data?: unknown }).data;
    if (data && typeof data === 'object' && typeof (data as { reason?: unknown }).reason === 'string') {
        return (data as { reason: string }).reason;
    }
    const reason = (body as { reason?: unknown }).reason;
    return typeof reason === 'string' ? reason : undefined;
}

export async function loadPublishedSurvey(
    host: IMobileHostServices,
    key: string,
    ref: ISurveySectionRef,
): Promise<IPublishedSurvey> {
    const res = await host.request<{ data: IPublishedSurvey }>({
        path: `${PLUGIN_API_PATH}/published/${encodeURIComponent(key)}`,
        method: 'GET',
        query: sectionQuery(ref),
    });
    return unwrap<IPublishedSurvey>(res);
}

export async function fetchDraft(
    host: IMobileHostServices,
    key: string,
    ref: ISurveySectionRef,
    responseId?: string,
): Promise<IDraftPayload | null> {
    const res = await host.request<{ data: IDraftPayload | null }>({
        path: `${PLUGIN_API_PATH}/published/${encodeURIComponent(key)}/progress`,
        method: 'GET',
        query: sectionQuery(ref, responseId ? { responseId } : {}),
    });
    return unwrap<IDraftPayload | null>(res);
}

export async function saveProgress(
    host: IMobileHostServices,
    key: string,
    ref: ISurveySectionRef,
    payload: { responseId?: string; pageNo: number; payload: Record<string, unknown> },
): Promise<IDraftPayload> {
    const res = await host.request<{ data: IDraftPayload }>({
        path: `${PLUGIN_API_PATH}/published/${encodeURIComponent(key)}/progress`,
        method: 'PUT',
        query: sectionQuery(ref),
        body: payload,
    });
    return unwrap<IDraftPayload>(res);
}

/** The server reads every limit from the section; the client only says which response this is. */
export async function submitSurvey(
    host: IMobileHostServices,
    key: string,
    ref: ISurveySectionRef,
    answers: Record<string, unknown>,
    submission?: ISubmissionPayload,
): Promise<ISubmitResult> {
    const res = await host.request<{ data: ISubmitResult }>({
        path: `${PLUGIN_API_PATH}/published/${encodeURIComponent(key)}/submit`,
        method: 'POST',
        query: sectionQuery(ref),
        body: { answers, enforce: { responseId: submission?.responseId, editMode: submission?.editMode ?? false, progress: submission?.progress ?? {} } },
    });
    return unwrap<ISubmitResult>(res);
}

/**
 * Uploads a file answer through the host (`host.upload`, C27); the server
 * stores it as a core form file of the response and answers its key and a
 * signed link. The caller checks the host can upload.
 */
export async function uploadSurveyFile(
    host: Required<Pick<IMobileHostServices, 'upload'>>,
    key: string,
    ref: ISurveySectionRef,
    file: { responseId: string; questionName: string; name: string; mimeType: string; base64: string },
): Promise<IUploadedFile> {
    const res = await host.upload<{ data: IUploadedFile }>({
        path: `${PLUGIN_API_PATH}/published/${encodeURIComponent(key)}/files`,
        query: sectionQuery(ref),
        fields: { responseId: file.responseId, questionName: file.questionName },
        files: [{ field: 'file', name: file.name, type: file.mimeType || 'application/octet-stream', base64: file.base64 }],
    });
    return unwrap<IUploadedFile>(res);
}

/** Drops the saved progress of a response (when the time limit runs out). */
export async function discardProgress(
    host: IMobileHostServices,
    key: string,
    ref: ISurveySectionRef,
    responseId: string,
): Promise<void> {
    const res = await host.request({
        path: `${PLUGIN_API_PATH}/published/${encodeURIComponent(key)}/progress`,
        method: 'DELETE',
        query: sectionQuery(ref, { responseId }),
    });
    unwrap<unknown>(res);
}
