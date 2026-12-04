/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Refusal reasons the server sends (`data.reason`) that the WebView runtime
 * also reads. Framework-free: the WebView bundle (Vite, browser) imports it,
 * so it must never import `react-native`.
 */

/** The link's response was started on another device or by someone else. */
export const REASON_STARTED_ELSEWHERE = 'response_started_elsewhere';
