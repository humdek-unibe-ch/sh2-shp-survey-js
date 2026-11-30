/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Pure, DOM-free helpers shared by the WebView runtime controller and the
 * host shell. The server decides every limit (once per user, the daily
 * window, anonymous access) from the stored section; nothing here re-checks
 * them on the client.
 */

import { stripHtmlToText } from '@selfhelp/shared';

/** SurveyJS keeps the comment of an "Other" choice under `<question><commentSuffix>`
 * (default `-Comment`). Every answer key is a column of the core data table, which
 * takes only letters, digits, `_` and `.`, so the runtime uses `_Comment`, like the
 * web runtime (`frontend/src/runtime/storageSettings.ts`). */
export const COMMENT_SUFFIX = '_Comment';

/** Generate a `R_...` response id; uses Web Crypto when available. */
export function cryptoRandomHex(byteLength: number): string {
    const bytes = new Uint8Array(byteLength);
    const webCrypto = (globalThis as { crypto?: { getRandomValues?: (array: Uint8Array) => void } }).crypto;
    if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
        webCrypto.getRandomValues(bytes);
    } else {
        for (let i = 0; i < byteLength; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** The path the server gives signed file links: the web BFF, which forwards `/api/*` to `/cms-api/v1/*`. */
const BFF_FILE_PATH = '/api/plugins/sh2-shp-survey-js/files';

/**
 * A file link the app can open. The server writes the web's BFF path; the app
 * has no BFF and calls the backend itself, so the link goes to the same route
 * under `/cms-api/v1`. The link carries its own signature, no token. Any other
 * link is not ours: null.
 */
export function appFileUrl(apiBaseUrl: string | null, url: string): string | null {
    if (!apiBaseUrl || !url.startsWith(`${BFF_FILE_PATH}?`)) return null;
    return `${apiBaseUrl.replace(/\/+$/, '')}/cms-api/v1${url.slice('/api'.length)}`;
}

export function newResponseId(): string {
    return `R_${cryptoRandomHex(8)}`;
}

/**
 * A section text as plain text, or null when the section leaves it empty
 * (then nothing is shown). Mobile has no host sanitizer, so editor HTML loses
 * its markup (plugins.md: `stripHtmlToText` on mobile).
 */
export function sectionText(label: string | null): string | null {
    const text = stripHtmlToText(label ?? '').replace(/\s+/g, ' ').trim();
    return text === '' ? null : text;
}
