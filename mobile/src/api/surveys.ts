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
 * (`published`), per-page progress (`progress`), submit (`submit`). The
 * file/choices/edit pipeline stays web-only.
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

export interface IDraftPayload {
    responseId: string;
    pageNo: number;
    payload: Record<string, unknown>;
    lastSavedAt: string | null;
}

export interface ISubmissionEnforcePayload {
    oncePerUser?: boolean;
    oncePerSchedule?: boolean;
    allowAnonymous?: boolean;
    windowStart?: string | null;
    windowEnd?: string | null;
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
 * The guest key for this app run: a random 128-bit id sent as the
 * `guest_key` query parameter (a custom header would fail the CORS preflight
 * when the shell is cross-origin). It finds a guest's response again within
 * the run; a signed-in participant is found by their account.
 */
let guestKey: string | null = null;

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

/** The server ignores any limit in `enforce`: it reads them from the section. */
export async function submitSurvey(
    host: IMobileHostServices,
    key: string,
    ref: ISurveySectionRef,
    answers: Record<string, unknown>,
    enforce?: ISubmissionEnforcePayload,
): Promise<ISubmitResult> {
    const res = await host.request<{ data: ISubmitResult }>({
        path: `${PLUGIN_API_PATH}/published/${encodeURIComponent(key)}/submit`,
        method: 'POST',
        query: sectionQuery(ref),
        body: { answers, enforce: { responseId: enforce?.responseId, editMode: enforce?.editMode ?? false, progress: enforce?.progress ?? {} } },
    });
    return unwrap<ISubmitResult>(res);
}
