/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Claim tokens of responses opened by a link code (`auto_session_key`,
 * `update_based_on`). The code in the link names the response; this browser
 * proves it is the guest's with the token the server made on the first save.
 * The server names each token (`key`) without showing the code.
 *
 * Without storage (private mode) a token lives for the page only.
 */

const STORAGE_PREFIX = 'tpfwb-surveyjs:claim:';
export const CLAIM_TOKEN_HEADER = 'X-SurveyJs-Claim-Token';

export interface ISurveyClaim {
    key: string;
    token: string;
}

const tokens = new Map<string, string>();
/** The link code each section is open with now. */
const keyOfSection = new Map<number, string>();

/** The section's link code, as the server names it; null without one. */
export function openClaim(sectionId: number, key: string | null | undefined): void {
    if (key) keyOfSection.set(sectionId, key);
    else keyOfSection.delete(sectionId);
}

/** Keeps a token the server just made; nothing to do when it made none. */
export function keepClaim(sectionId: number, claim: ISurveyClaim | null | undefined): void {
    if (!claim) return;
    keyOfSection.set(sectionId, claim.key);
    tokens.set(claim.key, claim.token);
    try {
        window.localStorage.setItem(STORAGE_PREFIX + claim.key, claim.token);
    } catch {
        // kept for the page only
    }
}

export function claimHeaders(sectionId: number): Record<string, string> {
    const key = keyOfSection.get(sectionId);
    if (key === undefined) return {};
    let token = tokens.get(key) ?? null;
    if (token === null) {
        try {
            token = window.localStorage.getItem(STORAGE_PREFIX + key);
        } catch {
            // no storage, no token
        }
    }
    return token !== null ? { [CLAIM_TOKEN_HEADER]: token } : {};
}
