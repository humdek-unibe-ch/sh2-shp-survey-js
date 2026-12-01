/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Typed bridge contract tests (WebView <-> native host).
 *
 * The bridge is a security boundary: each side validates EVERY inbound message
 * against the expected shape and drops anything else (no `eval`, no trusting
 * arbitrary data). These tests assert the guards accept well-formed intents /
 * results and reject malformed, wrong-source, wrong-direction, and hostile
 * payloads.
 */

import { describe, expect, it } from 'vitest';

import {
    BRIDGE_SOURCE,
    isHostToWebviewMessage,
    isWebviewToHostMessage,
} from '../../src/bridge/messages';

describe('isWebviewToHostMessage', () => {
    it('accepts well-formed intents', () => {
        expect(isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'READY', protocolVersion: 1 })).toBe(true);
        expect(isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'LOAD_SURVEY', surveyKey: 'k' })).toBe(true);
        expect(
            isWebviewToHostMessage({
                source: BRIDGE_SOURCE,
                type: 'SAVE_PROGRESS',
                responseId: 'R_1',
                pageNo: 2,
                data: { q: 1 },
            }),
        ).toBe(true);
        expect(
            isWebviewToHostMessage({
                source: BRIDGE_SOURCE,
                type: 'SUBMIT_SURVEY',
                responseId: null,
                data: {},
                submission: {},
            }),
        ).toBe(true);
        expect(isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'DISCARD_PROGRESS', responseId: 'R_1' })).toBe(true);
        expect(isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'RESIZE', height: 640 })).toBe(true);
        expect(
            isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'REQUEST_REDIRECT', target: '/x', external: false }),
        ).toBe(true);
    });

    it('rejects malformed / hostile / wrong-direction payloads', () => {
        expect(isWebviewToHostMessage(null)).toBe(false);
        expect(isWebviewToHostMessage('READY')).toBe(false);
        expect(isWebviewToHostMessage({ source: 'evil', type: 'READY' })).toBe(false);
        expect(isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'NOPE' })).toBe(false);
        // missing required fields
        expect(isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'LOAD_SURVEY' })).toBe(false);
        expect(isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'SAVE_PROGRESS', responseId: 'R', pageNo: '2', data: {} })).toBe(false);
        expect(isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'RESIZE', height: 'tall' })).toBe(false);
        expect(isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'DISCARD_PROGRESS', responseId: '' })).toBe(false);
        // the old submit shape (client limits in `enforce`) is no longer accepted
        expect(isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'SUBMIT_SURVEY', responseId: null, data: {}, enforce: {} })).toBe(false);
        expect(isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'REQUEST_REDIRECT', target: '/x', external: 'no' })).toBe(false);
        // a host->webview type is NOT a valid webview->host message
        expect(isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'SURVEY_LOADED', definition: {}, state: {} })).toBe(false);
    });
});

describe('isHostToWebviewMessage', () => {
    it('accepts well-formed results / inputs', () => {
        expect(
            isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'INIT', surveyKey: 'k', texts: {}, apiBaseUrl: 'https://cms.example.com', uploadMaxBytes: 0 }),
        ).toBe(true);
        expect(
            isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'INIT', surveyKey: 'k', texts: {}, apiBaseUrl: null, uploadMaxBytes: 0 }),
        ).toBe(true);
        expect(
            isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'SURVEY_LOADED', definition: {}, runtimeConfig: {}, state: {} }),
        ).toBe(true);
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'PROGRESS_SAVED', ok: true })).toBe(true);
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'SUBMIT_RESULT', ok: true })).toBe(true);
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'SESSION_EXPIRED' })).toBe(true);
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'SET_LOCALE', locale: 'de' })).toBe(true);
        // the app's light/dark mode, so the survey follows it
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'SET_THEME', theme: 'dark' })).toBe(true);
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'SET_THEME', theme: 'light' })).toBe(true);
    });

    it('rejects malformed / wrong-direction payloads', () => {
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'INIT', surveyKey: 'k' })).toBe(false);
        // protocol 3: an INIT without the upload limit is from an older shell
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'INIT', surveyKey: 'k', texts: {} })).toBe(false);
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'SURVEY_LOADED', definition: {} })).toBe(false);
        // the settings come from the server, so a load without them is dropped
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'SURVEY_LOADED', definition: {}, state: {} })).toBe(false);
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'INIT', surveyKey: 'k', config: {} })).toBe(false);
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'SET_LOCALE' })).toBe(false);
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'SET_THEME', theme: 'sepia' })).toBe(false);
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'SET_THEME' })).toBe(false);
        // a webview->host type is NOT a valid host->webview message
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'LOAD_SURVEY', surveyKey: 'k' })).toBe(false);
    });
});

describe('uploads and permissions over the bridge', () => {
    const upload = {
        source: BRIDGE_SOURCE,
        type: 'UPLOAD_FILE',
        requestId: 'r1',
        responseId: 'R_1',
        pageNo: 0,
        data: { name: 'Ana' },
        questionName: 'photo',
        name: 'me.png',
        mimeType: 'image/png',
        base64: 'iVBORw0KGgo=',
    };

    it('lets the runtime ask for an upload, a permission and the app settings', () => {
        expect(isWebviewToHostMessage(upload)).toBe(true);
        expect(isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'REQUEST_PERMISSION', requestId: 'r2', kind: 'microphone' })).toBe(true);
        expect(isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'OPEN_APP_SETTINGS' })).toBe(true);
    });

    it('drops an upload without its file, response or answers so far, and a permission the app does not grant', () => {
        expect(isWebviewToHostMessage({ ...upload, base64: '' })).toBe(false);
        expect(isWebviewToHostMessage({ ...upload, responseId: '' })).toBe(false);
        expect(isWebviewToHostMessage({ ...upload, data: undefined })).toBe(false);
        expect(isWebviewToHostMessage({ ...upload, requestId: undefined })).toBe(false);
        expect(isWebviewToHostMessage({ source: BRIDGE_SOURCE, type: 'REQUEST_PERMISSION', requestId: 'r2', kind: 'location' })).toBe(false);
    });

    it('accepts the host answers and drops answers of the wrong shape', () => {
        const file = { key: 'uploads/form-files/1_abc_me.png', filename: 'me.png', mimeType: 'image/png', downloadUrl: '/api/x' };
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'UPLOAD_RESULT', requestId: 'r1', ok: true, file })).toBe(true);
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'UPLOAD_RESULT', requestId: 'r1', ok: false, message: 'Too large' })).toBe(true);
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'PERMISSION_RESULT', requestId: 'r2', state: 'blocked' })).toBe(true);

        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'UPLOAD_RESULT', requestId: 'r1', ok: true, file: { key: '' } })).toBe(false);
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'UPLOAD_RESULT', requestId: 'r1', ok: false })).toBe(false);
        expect(isHostToWebviewMessage({ source: BRIDGE_SOURCE, type: 'PERMISSION_RESULT', requestId: 'r2', state: 'maybe' })).toBe(false);
        // the runtime's own request is not an answer
        expect(isHostToWebviewMessage(upload)).toBe(false);
    });
});
