/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Wires the plugin's file pipeline into a SurveyJS runtime model so
 * the custom question types (`gpx`, `video`, `microphone`) and the
 * built-in `file` type upload through the plugin's `/files` endpoint,
 * which stores each file as a core form file of the response, instead
 * of base64-embedding the payload into `data_cells`.
 *
 * The answer names each file by its key; the server drops the links on
 * save and adds fresh ones on load. Clearing a file only changes the
 * answer: the file stays in the response's history, like a core form edit.
 *
 * Shared by the web runtime and the app's WebView runtime (mobile), so it
 * imports no host or map code: each runtime passes what it has.
 */

import type { ISurveyModel } from 'survey-core';
import type { IUploadedFile } from '../api/surveys';
import type { IGpxTrack } from './gpx';
import { mountGpxQuestion } from './gpx';
import { mountMicrophoneQuestion } from './microphone';
import type { TRecordingRefusal } from './texts';
import { mountVideoQuestion } from './video';

export interface IRuntimeFileBridge {
    surveyKey: string;
    responseIdProvider: () => string;
    uploadFile: (questionName: string, file: File) => Promise<IUploadedFile>;
    /** The map of a GPX answer (web: Leaflet); without it the answer shows its numbers only. */
    renderGpxMap?: (mapEl: HTMLElement, track: IGpxTrack) => Promise<void>;
    /** Runs before a recording starts (the app asks the system for the microphone); a reason refuses it. */
    beforeRecording?: () => Promise<TRecordingRefusal | null>;
    /** A stored file link as this runtime can open it (the app has no BFF); null when it cannot. */
    fileUrl?: (url: string) => string | null;
}

/**
 * The server's text for a refused upload (wrong type, too large, not your response), shown to the participant:
 * the envelope's `message`; its `error` is a code and never shown.
 */
export function uploadErrorMessage(error: unknown): string {
    const body = (error as { body?: { message?: unknown } } | null)?.body;
    return typeof body?.message === 'string' && body.message !== '' ? body.message : 'The file could not be uploaded.';
}

/**
 * Where a custom question draws its own UI: a div of ours inside the question's
 * content area, so SurveyJS keeps the title, description and padding, and the
 * inner `file` / `expression` control it renders there is hidden by CSS.
 */
export function customQuestionMount(questionElement: HTMLElement): HTMLElement {
    const content = questionElement.querySelector<HTMLElement>('.sd-question__content') ?? questionElement;
    content.classList.add('tpfwb-cq-host');
    let mount = content.querySelector<HTMLElement>(':scope > .tpfwb-cq-mount');
    if (!mount) {
        mount = document.createElement('div');
        mount.className = 'tpfwb-cq-mount';
        content.appendChild(mount);
    }
    return mount;
}

export function registerCustomQuestionRuntime(
    model: ISurveyModel,
    bridge: IRuntimeFileBridge,
): void {
    // SurveyJS keeps a file inside the answer by default ("store as text");
    // a file is an upload named by its key instead, whatever the survey says.
    const questions = (model as unknown as { getAllQuestions?: () => Array<{ getType: () => string; storeDataAsText?: boolean }> }).getAllQuestions?.() ?? [];
    for (const question of questions) {
        if (question.getType() === 'file') question.storeDataAsText = false;
    }
    const upload = (questionName: string, file: File): Promise<IUploadedFile> =>
        bridge.uploadFile(questionName, file).catch((error: unknown) => {
            throw new Error(uploadErrorMessage(error));
        });
    // Per-question host element mount for the renderers that need a
    // dedicated UI (video player, GPX map, microphone recorder).
    model.onAfterRenderQuestion.add((sender, options) => {
        const q = options.question as {
            getType: () => string;
            name: string;
            value: unknown;
            readOnly: boolean;
            isRequired: boolean;
            getPropertyValue: (name: string) => unknown;
            getLocalizableStringText?: (name: string) => string;
            customWidget?: unknown;
        };
        const type = q.getType();
        const setAnswer = (value: unknown): void => {
            const target = sender as unknown as { setValue?: (name: string, value: unknown) => void; data: Record<string, unknown> };
            if (typeof target.setValue === 'function') {
                target.setValue(q.name, value);
            } else {
                target.data = { ...target.data, [q.name]: value };
            }
        };
        if (type !== 'video' && type !== 'gpx' && type !== 'microphone') return;
        const mount = customQuestionMount(options.htmlElement);
        switch (type) {
            case 'video':
                mountVideoQuestion(sender, mount, q);
                break;
            case 'gpx':
                void mountGpxQuestion(mount, q, {
                    setAnswer,
                    uploadFile: upload,
                    renderMap: bridge.renderGpxMap,
                });
                break;
            case 'microphone':
                void mountMicrophoneQuestion(mount, q, {
                    setAnswer,
                    uploadFile: upload,
                    prepare: bridge.beforeRecording,
                    fileUrl: bridge.fileUrl,
                });
                break;
        }
    });

    model.onUploadFiles.add((_sender, options) => {
        const files: File[] = Array.isArray(options.files) ? options.files : [];
        if (files.length === 0) {
            options.callback('error');
            return;
        }
        const question = options.question as { name?: string } | undefined;
        const questionName = options.name ?? question?.name ?? 'file';

        Promise.all(files.map((file) => upload(questionName, file).then((entry) => ({ file, entry }))))
            .then((uploaded) => {
                options.callback(
                    'success',
                    uploaded.map(({ file, entry }) => ({
                        file,
                        content: JSON.stringify({
                            key: entry.key,
                            url: entry.downloadUrl,
                            filename: entry.filename,
                            mimeType: entry.mimeType,
                        }),
                    })),
                );
            })
            .catch((error: unknown) => {
                options.callback('error', error instanceof Error ? error.message : uploadErrorMessage(error));
            });
    });

    model.onDownloadFile.add((_sender, options) => {
        // `content` is the JSON pointer `{key, url, filename, mimeType}` from
        // SurveyFileAnswers::toClient; a bare URL is not accepted.
        const value = options.content;
        let url: string | undefined;
        if (typeof value === 'string' && value.startsWith('{')) {
            try {
                const parsed = JSON.parse(value) as { url?: unknown };
                url = typeof parsed.url === 'string' ? parsed.url : undefined;
            } catch {
                url = undefined;
            }
        }
        if (typeof url === 'string' && url !== '' && bridge.fileUrl) {
            url = bridge.fileUrl(url) ?? undefined;
        }
        if (typeof url === 'string' && url !== '') {
            options.callback('success', url);
            return;
        }
        options.callback('error');
    });

    // The file stays in the response's history; clearing only changes the answer.
    model.onClearFiles.add((_sender, options) => {
        options.callback('success');
    });
}
