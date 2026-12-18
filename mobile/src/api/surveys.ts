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

import type { IMobileHostServices } from '@tpfwb/shared/plugin-sdk';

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
    /** Who is answering: `user:<public id>` or `guest`. */
    viewer: string;
    /** Outside the section's daily window, in the participant's timezone. */
    notActive: boolean;
    lockoutReason: { reason: string; responseId: string; submittedAt: string | null } | null;
    draft: { responseId: string; pageNo: number; lastSavedAt: string | null } | null;
    completedResponseId: string | null;
    /** Names the claim token of the link's code; null when there is none. */
    claimKey?: string | null;
    /** A guest key the server made because the call carried none. */
    guestKey?: string | null;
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
    /** The record's public id (a UUID). */
    recordId: string;
    responseId: string;
    submittedAt: string;
    claim?: ISurveyClaim | null;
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
    claim?: ISurveyClaim | null;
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

const PLUGIN_API_PATH = '/cms-api/v1/plugins/tpfwb-pl-survey_js';

/**
 * The guest key: a random 128-bit id sent with every call ({@link sectionRequest}).
 * It finds a guest's response again; a signed-in participant is
 * found by their account. Like the web keeps it in the browser, the app keeps
 * it on the device ({@link restoreGuestKey}); it is not an auth token.
 */
let guestKey: string | null = null;
let guestKeyRestore: Promise<void> | null = null;

const PLUGIN_ID = 'tpfwb-pl-survey_js';
const GUEST_KEY_ITEM = 'guest_key';
const CLAIM_ITEM = 'claim_';

export { REASON_STARTED_ELSEWHERE } from './reasons';

/**
 * Reads the guest key from the plugin's device storage (host service C29), or
 * makes and stores one, once per app run, so a guest finds their unfinished
 * survey again after the app was closed. An app without a secure random source
 * sends none at first; the server then makes it ({@link adoptGuestKey}).
 * Plugin storage is required (`compatibility.mobile` >= 0.4.0); there is no
 * in-memory-only path for a host without it.
 */
export function restoreGuestKey(host: IMobileHostServices): Promise<void> {
    guestKeyRestore ??= (async () => {
        if (typeof host.getPluginStorage !== 'function') {
            throw new SurveyHostError(
                'SurveyJS needs plugin storage on the device (update the TPF Workbench mobile app).',
                500,
                'host_storage_required',
            );
        }
        const storage = host.getPluginStorage(PLUGIN_ID);
        try {
            const stored = await storage.getItem(GUEST_KEY_ITEM);
            if (stored && /^[a-f0-9]{32}$/i.test(stored)) {
                guestKey = stored;
                return;
            }
        } catch {
            // Read failed; try to make a fresh key below.
        }
        const made = newGuestKey();
        if (made !== null) await adoptGuestKey(host, made);
    })();
    return guestKeyRestore;
}

/** Keeps the first guest key of this app, its own or the server's. */
async function adoptGuestKey(host: IMobileHostServices, key: string): Promise<void> {
    if (guestKey !== null) return;
    guestKey = key;
    await store(host, GUEST_KEY_ITEM, key);
}

async function store(host: IMobileHostServices, item: string, value: string): Promise<void> {
    if (typeof host.getPluginStorage !== 'function') {
        throw new SurveyHostError(
            'SurveyJS needs plugin storage on the device (update the TPF Workbench mobile app).',
            500,
            'host_storage_required',
        );
    }
    await host.getPluginStorage(PLUGIN_ID).setItem(item, value);
}

/** A random 128-bit key, or null when this app has no secure random source. */
function newGuestKey(): string | null {
    const secure = (globalThis as { crypto?: { getRandomValues?: (b: Uint8Array) => Uint8Array } }).crypto;
    if (!secure?.getRandomValues) return null;
    const bytes = new Uint8Array(16);
    secure.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A claim token made by a save: it proves this app started the response of a link code. */
export interface ISurveyClaim {
    key: string;
    token: string;
}

const claimTokens = new Map<string, string>();
/** The link code each section is open with now, as the server names it. */
const claimKeyOfSection = new Map<number, string>();

async function openClaim(host: IMobileHostServices, ref: ISurveySectionRef, key: string | null | undefined): Promise<void> {
    if (!key) {
        claimKeyOfSection.delete(ref.sectionId);
        return;
    }
    claimKeyOfSection.set(ref.sectionId, key);
    if (claimTokens.has(key)) return;
    if (typeof host.getPluginStorage !== 'function') return;
    try {
        const stored = await host.getPluginStorage(PLUGIN_ID).getItem(CLAIM_ITEM + key);
        if (stored) claimTokens.set(key, stored);
    } catch {
        // no stored token
    }
}

async function keepClaim(host: IMobileHostServices, ref: ISurveySectionRef, claim: ISurveyClaim | null | undefined): Promise<void> {
    if (!claim) return;
    claimKeyOfSection.set(ref.sectionId, claim.key);
    claimTokens.set(claim.key, claim.token);
    await store(host, CLAIM_ITEM + claim.key, claim.token);
}

const GUEST_KEY_HEADER = 'X-SurveyJs-Guest-Key';
const CLAIM_TOKEN_HEADER = 'X-SurveyJs-Claim-Token';

type TQuery = Record<string, string | number | boolean>;

/**
 * Page and section of a call in the query, the guest secrets in headers: a URL
 * ends up in logs. The plugin declares both headers (`security.requestHeaders`),
 * so the host lets them through CORS for the app in a browser (Expo web, the CMS
 * mobile preview) too.
 */
function sectionRequest(ref: ISurveySectionRef, extra: TQuery = {}): { query: TQuery; headers?: Record<string, string> } {
    guestKey ??= newGuestKey();
    const claimToken = claimTokens.get(claimKeyOfSection.get(ref.sectionId) ?? '');
    const headers: Record<string, string> = {
        ...(guestKey !== null ? { [GUEST_KEY_HEADER]: guestKey } : {}),
        ...(claimToken !== undefined ? { [CLAIM_TOKEN_HEADER]: claimToken } : {}),
    };
    const query: TQuery = { page_id: ref.pageId, section_id: ref.sectionId, ...extra };
    return Object.keys(headers).length > 0 ? { query, headers } : { query };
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

/** A refusal's reason: `data.reason` in the TPF Workbench envelope (or a bare `reason`). */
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
        ...sectionRequest(ref),
    });
    const published = unwrap<IPublishedSurvey>(res);
    if (published.state?.guestKey) await adoptGuestKey(host, published.state.guestKey);
    await openClaim(host, ref, published.state?.claimKey);
    return published;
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
        ...sectionRequest(ref, responseId ? { responseId } : {}),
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
        ...sectionRequest(ref),
        body: payload,
    });
    const saved = unwrap<IDraftPayload>(res);
    await keepClaim(host, ref, saved.claim);
    return saved;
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
        ...sectionRequest(ref),
        body: (() => {
            const prompt = host.pagePrompt?.() ?? null;
            const enforce = { responseId: submission?.responseId, editMode: submission?.editMode ?? false, progress: submission?.progress ?? {} };
            return prompt !== null && prompt !== '' ? { answers, enforce, prompt } : { answers, enforce };
        })(),
    });
    const saved = unwrap<ISubmitResult>(res);
    await keepClaim(host, ref, saved.claim);
    return saved;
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
        ...sectionRequest(ref),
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
        ...sectionRequest(ref, { responseId }),
    });
    unwrap<unknown>(res);
}
