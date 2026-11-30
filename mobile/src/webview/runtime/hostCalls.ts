/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Calls from the WebView runtime to the native host that wait for an answer:
 * a file upload (`UPLOAD_FILE` -> `UPLOAD_RESULT`) and a permission request
 * (`REQUEST_PERMISSION` -> `PERMISSION_RESULT`), paired by `requestId`.
 *
 * Built only by the WebView Vite bundle (it reads files with `FileReader`).
 */

import {
    BRIDGE_SOURCE,
    type IBridgeUploadedFile,
    type TBridgePermission,
    type TBridgePermissionState,
    type THostToWebviewMessage,
    type TWebviewToHostMessage,
} from '../../bridge/messages';

/** What the host needs to save the answers so far before an upload. */
export interface IUploadProgress {
    responseId: string;
    pageNo: number;
    data: Record<string, unknown>;
    locale?: string;
}

export interface IHostCalls {
    upload(progress: IUploadProgress, questionName: string, file: File): Promise<IBridgeUploadedFile>;
    permission(kind: TBridgePermission): Promise<TBridgePermissionState>;
    openSettings(): void;
    /** Settles a waiting call; true when the message was its answer. */
    handle(message: THostToWebviewMessage): boolean;
}

type TPending =
    | { kind: 'upload'; resolve: (file: IBridgeUploadedFile) => void; reject: (error: Error) => void }
    | { kind: 'permission'; resolve: (state: TBridgePermissionState) => void };

/** A file's bytes as base64, without the `data:` prefix. */
function readBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const result = typeof reader.result === 'string' ? reader.result : '';
            resolve(result.slice(result.indexOf(',') + 1));
        };
        reader.onerror = () => reject(new Error('The file could not be read.'));
        reader.readAsDataURL(file);
    });
}

export function createHostCalls(post: (message: TWebviewToHostMessage) => void, uploadMaxBytes: number): IHostCalls {
    const pending = new Map<string, TPending>();
    let counter = 0;
    const nextId = (): string => `r${++counter}`;

    return {
        async upload(progress, questionName, file) {
            if (uploadMaxBytes <= 0) throw new Error('File uploads need a newer version of the app.');
            if (file.size > uploadMaxBytes) {
                throw new Error(`The file is too large (at most ${Math.floor(uploadMaxBytes / (1024 * 1024))} MB).`);
            }
            const base64 = await readBase64(file);
            const requestId = nextId();
            return new Promise<IBridgeUploadedFile>((resolve, reject) => {
                pending.set(requestId, { kind: 'upload', resolve, reject });
                post({
                    source: BRIDGE_SOURCE,
                    type: 'UPLOAD_FILE',
                    requestId,
                    ...progress,
                    questionName,
                    name: file.name,
                    mimeType: file.type,
                    base64,
                });
            });
        },
        permission(kind) {
            const requestId = nextId();
            return new Promise<TBridgePermissionState>((resolve) => {
                pending.set(requestId, { kind: 'permission', resolve });
                post({ source: BRIDGE_SOURCE, type: 'REQUEST_PERMISSION', requestId, kind });
            });
        },
        openSettings() {
            post({ source: BRIDGE_SOURCE, type: 'OPEN_APP_SETTINGS' });
        },
        handle(message) {
            if (message.type !== 'UPLOAD_RESULT' && message.type !== 'PERMISSION_RESULT') return false;
            const call = pending.get(message.requestId);
            if (!call) return true;
            pending.delete(message.requestId);
            if (message.type === 'PERMISSION_RESULT' && call.kind === 'permission') {
                call.resolve(message.state);
            } else if (message.type === 'UPLOAD_RESULT' && call.kind === 'upload') {
                if (message.ok) call.resolve(message.file);
                else call.reject(new Error(message.message));
            }
            return true;
        },
    };
}
