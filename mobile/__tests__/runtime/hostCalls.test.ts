/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The WebView runtime waits for the host's answer to an upload or a
 * permission request: each answer settles only the call with its `requestId`,
 * a file over the host's limit is refused before it is read, and the server's
 * refusal reaches the participant.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { BRIDGE_SOURCE, type TWebviewToHostMessage } from '../../src/bridge/messages';
import { createHostCalls } from '../../src/webview/runtime/hostCalls';

/** Node has `File` but no `FileReader`; this one reads a file as a `data:` URL like the browser's. */
class FakeFileReader {
    result: string | null = null;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    readAsDataURL(file: Blob): void {
        void file.arrayBuffer().then((bytes) => {
            this.result = `data:${file.type};base64,${Buffer.from(bytes).toString('base64')}`;
            this.onload?.();
        });
    }
}

const progress = { responseId: 'R_1', pageNo: 1, data: { name: 'Ana' }, locale: 'de' };
const stored = { key: 'uploads/form-files/9_ab12cd34_me.txt', filename: 'me.txt', mimeType: 'text/plain', downloadUrl: '/api/x' };

describe('calls that wait for the host', () => {
    const original = (globalThis as { FileReader?: unknown }).FileReader;
    let sent: TWebviewToHostMessage[];

    beforeEach(() => {
        (globalThis as { FileReader?: unknown }).FileReader = FakeFileReader;
        sent = [];
    });
    afterEach(() => {
        (globalThis as { FileReader?: unknown }).FileReader = original;
    });

    it('sends a file with the answers so far and gets back the stored file', async () => {
        const calls = createHostCalls((message) => sent.push(message), 1024);
        const uploaded = calls.upload(progress, 'photo', new File(['hi'], 'me.txt', { type: 'text/plain' }));
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(sent[0]).toMatchObject({ type: 'UPLOAD_FILE', responseId: 'R_1', pageNo: 1, data: { name: 'Ana' }, questionName: 'photo', name: 'me.txt', mimeType: 'text/plain', base64: 'aGk=' });
        const requestId = (sent[0] as { requestId: string }).requestId;
        expect(calls.handle({ source: BRIDGE_SOURCE, type: 'UPLOAD_RESULT', requestId, ok: true, file: stored })).toBe(true);
        await expect(uploaded).resolves.toEqual(stored);
    });

    it('passes on the server refusal', async () => {
        const calls = createHostCalls((message) => sent.push(message), 1024);
        const uploaded = calls.upload(progress, 'photo', new File(['hi'], 'me.txt'));
        await new Promise((resolve) => setTimeout(resolve, 0));
        const requestId = (sent[0] as { requestId: string }).requestId;

        calls.handle({ source: BRIDGE_SOURCE, type: 'UPLOAD_RESULT', requestId, ok: false, message: 'This file type is not allowed.' });

        await expect(uploaded).rejects.toThrow('This file type is not allowed.');
    });

    it('refuses a file over the limit, or any file on an app that cannot upload, without sending it', async () => {
        await expect(createHostCalls((message) => sent.push(message), 1).upload(progress, 'photo', new File(['hi'], 'me.txt'))).rejects.toThrow('too large');
        await expect(createHostCalls((message) => sent.push(message), 0).upload(progress, 'photo', new File(['hi'], 'me.txt'))).rejects.toThrow('newer version');
        expect(sent).toEqual([]);
    });

    it('settles each permission request with its own answer only', async () => {
        const calls = createHostCalls((message) => sent.push(message), 0);
        const first = calls.permission('microphone');
        const second = calls.permission('camera');
        const [a, b] = sent as Array<{ requestId: string; kind: string }>;
        expect([a?.kind, b?.kind]).toEqual(['microphone', 'camera']);

        calls.handle({ source: BRIDGE_SOURCE, type: 'PERMISSION_RESULT', requestId: b?.requestId ?? '', state: 'denied' });
        calls.handle({ source: BRIDGE_SOURCE, type: 'PERMISSION_RESULT', requestId: a?.requestId ?? '', state: 'granted' });

        await expect(first).resolves.toBe('granted');
        await expect(second).resolves.toBe('denied');
    });

    it('leaves other host messages to the survey', () => {
        const calls = createHostCalls((message) => sent.push(message), 0);
        expect(calls.handle({ source: BRIDGE_SOURCE, type: 'SET_LOCALE', locale: 'de' })).toBe(false);
        expect(calls.handle({ source: BRIDGE_SOURCE, type: 'PERMISSION_RESULT', requestId: 'unknown', state: 'granted' })).toBe(true);
    });
});
