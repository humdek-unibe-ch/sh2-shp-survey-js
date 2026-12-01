/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Microphone (audio recording) custom question type.
 *
 * Ports the legacy `surveyjs-widgets` microphone behaviour to a
 * dependency-free WebRTC + `MediaRecorder` implementation. The
 * recorded blob is uploaded through the plugin's secure file pipeline
 * so the answer carries `{ url, durationMs }` — never a base64 blob
 * inside the data cell.
 */

import type { ComponentCollection as ComponentCollectionType, Serializer as SerializerType } from 'survey-core';
import { actionTitle } from './actionTitle';
import { CUSTOM_QUESTION_TITLES } from './titles';
import { type ITextSource, type TRecordingRefusal, RECORDING_REFUSAL_TEXT, addAuthorTexts, customText } from './texts';

interface IRegisterArgs {
    componentCollection: typeof ComponentCollectionType;
    serializer: typeof SerializerType;
}

export function registerMicrophoneQuestion({ componentCollection, serializer }: IRegisterArgs): void {
    componentCollection.Instance.add({
        name: 'microphone',
        title: CUSTOM_QUESTION_TITLES.microphone,
        iconName: 'icon-microphone',
        questionJSON: {
            type: 'file',
            acceptedTypes: 'audio/*',
            storeDataAsText: false,
            allowMultiple: false,
        },
        onLoaded(question) {
            const target = question as { setPropertyValue: (name: string, value: unknown) => void };
            target.setPropertyValue('renderAs', 'sh2-microphone-question');
        },
    });
    // After the component: it creates the `microphone` class the property belongs to.
    addProperty(serializer, 'microphone', {
        name: 'maxDurationSeconds:number',
        default: 60,
        category: 'general',
    });
    addAuthorTexts(serializer, 'microphone');
}

/** Recording formats in order of preference; Safari and iOS WebViews record only mp4. */
const RECORDING_TYPES = ['audio/webm', 'audio/mp4', 'audio/ogg'];

function addProperty(serializer: typeof SerializerType, className: string, descriptor: Record<string, unknown>): void {
    const existing = serializer.getProperty(className, String(descriptor.name).split(':')[0] ?? '');
    if (existing) return;
    serializer.addProperty(className, descriptor);
}

export async function mountMicrophoneQuestion(
    container: HTMLElement,
    question: ITextSource & {
        name: string;
        value: unknown;
        readOnly: boolean;
        getPropertyValue: (name: string) => unknown;
    },
    args: {
        uploadFile: (questionName: string, file: File) => Promise<{ key: string; downloadUrl: string; filename: string }>;
        setAnswer: (value: unknown) => void;
        /** Runs before recording (the app asks the system for the microphone); a reason refuses the recording. */
        prepare?: () => Promise<TRecordingRefusal | null>;
        /** A stored file link as this runtime can open it; null when it cannot. */
        fileUrl?: (url: string) => string | null;
    },
): Promise<void> {
    const text = (key: Parameters<typeof customText>[1], values?: Record<string, string>): string =>
        customText(question, key, values);
    container.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'sh2-microphone-question';
    container.appendChild(wrap);

    const controls = document.createElement('div');
    controls.className = 'sh2-microphone-question__controls';

    const btnRecord = document.createElement('button');
    btnRecord.type = 'button';
    btnRecord.className = 'sd-action sd-action--brand sd-action--primary sd-action--large sd-action--border sh2-cq-button';
    const dot = document.createElement('span');
    dot.className = 'sh2-microphone-question__dot';
    dot.setAttribute('aria-hidden', 'true');
    const recordLabel = document.createElement('span');
    recordLabel.textContent = text('recordText');
    btnRecord.append(actionTitle(dot, recordLabel));
    btnRecord.disabled = question.readOnly;

    const btnStop = document.createElement('button');
    btnStop.type = 'button';
    btnStop.className = 'sd-action sd-action--brand sd-action--tertiary-surface sd-action--large sd-action--border sh2-cq-button';
    btnStop.append(actionTitle(text('stopText')));
    btnStop.disabled = true;

    const status = document.createElement('div');
    status.className = 'sh2-microphone-question__status sh2-cq-hint';
    status.setAttribute('role', 'status');
    status.textContent = question.readOnly ? '' : text('readyText');

    const playback = document.createElement('audio');
    playback.controls = true;
    playback.preload = 'metadata';
    playback.hidden = true;

    controls.append(btnRecord, btnStop);
    wrap.append(controls, status, playback);

    const playable = (url: string): string => (args.fileUrl ? args.fileUrl(url) ?? '' : url);
    const showRecording = (url: string): void => {
        const src = playable(url);
        playback.src = src;
        playback.hidden = src === '';
        recordLabel.textContent = text('recordAgainText');
    };
    const clock = (ms: number): string => {
        const seconds = Math.floor(ms / 1000);
        return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    };

    let recorder: MediaRecorder | null = null;
    let stream: MediaStream | null = null;
    let chunks: BlobPart[] = [];
    let startedAt = 0;
    let ticker: number | undefined;
    const maxSeconds = Math.max(5, Number(question.getPropertyValue('maxDurationSeconds') ?? 60));
    const limit = clock(maxSeconds * 1000);
    const stopTicker = (): void => {
        window.clearInterval(ticker);
        wrap.classList.remove('is-recording');
    };

    btnRecord.addEventListener('click', async () => {
        chunks = [];
        const refused = args.prepare ? await args.prepare() : null;
        if (refused !== null) {
            status.textContent = text(RECORDING_REFUSAL_TEXT[refused]);
            return;
        }
        if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
            status.textContent = text('recordingUnavailable');
            return;
        }
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (err) {
            status.textContent = text('microphoneError', { reason: (err as Error).message });
            return;
        }
        const mimeType = RECORDING_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
        recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        recorder.addEventListener('dataavailable', (event) => {
            if (event.data.size > 0) chunks.push(event.data);
        });
        recorder.addEventListener('stop', async () => {
            stopTicker();
            const blob = new Blob(chunks, { type: recorder?.mimeType ?? 'audio/webm' });
            const durationMs = Date.now() - startedAt;
            stream?.getTracks().forEach((track) => track.stop());
            stream = null;
            recorder = null;
            // The server checks the content against the extension: Safari records mp4, others webm or ogg.
            const extension = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
            const fileName = `recording-${Date.now()}.${extension}`;
            const file = new File([blob], fileName, { type: blob.type });
            status.textContent = text('saving');
            try {
                const uploaded = await args.uploadFile(question.name, file);
                args.setAnswer({
                    url: uploaded.downloadUrl,
                    key: uploaded.key,
                    filename: uploaded.filename,
                    durationMs,
                    mimeType: blob.type,
                });
                showRecording(uploaded.downloadUrl);
                status.textContent = text('recorded', { time: clock(durationMs) });
            } catch (err) {
                status.textContent = text('uploadFailed', { reason: (err as Error).message });
            }
        });
        recorder.start();
        startedAt = Date.now();
        btnRecord.disabled = true;
        btnStop.disabled = false;
        wrap.classList.add('is-recording');
        const showElapsed = (): void => {
            status.textContent = text('recording', { time: `${clock(Date.now() - startedAt)} / ${limit}` });
        };
        showElapsed();
        ticker = window.setInterval(showElapsed, 1000);
        window.setTimeout(() => {
            if (recorder && recorder.state === 'recording') {
                recorder.stop();
                btnStop.disabled = true;
                btnRecord.disabled = question.readOnly;
            }
        }, maxSeconds * 1000);
    });

    btnStop.addEventListener('click', () => {
        if (recorder && recorder.state === 'recording') {
            recorder.stop();
        }
        btnStop.disabled = true;
        btnRecord.disabled = question.readOnly;
    });

    const initial = question.value as { url?: string; downloadUrl?: string; durationMs?: number } | null | undefined;
    const initialUrl = initial?.downloadUrl ?? initial?.url;
    if (initialUrl) {
        showRecording(initialUrl);
        status.textContent = question.readOnly ? '' : text('recorded', { time: clock(Number(initial?.durationMs ?? 0)) });
    }
}
