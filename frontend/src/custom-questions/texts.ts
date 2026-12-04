/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import type { Serializer as SerializerType } from 'survey-core';

/**
 * The texts the custom questions show, in English. The author texts
 * (`AUTHOR_TEXTS`) are localizable question properties: the author translates
 * them in the Creator's Translation tab like any title, and the survey shows
 * them in the page's language. An empty one shows the English text here.
 */
export const CUSTOM_QUESTION_TEXTS = {
    recordText: 'Record',
    recordAgainText: 'Record again',
    stopText: 'Stop',
    readyText: 'Ready to record.',
    chooseFileText: 'Choose a GPX file',
    chooseAnotherFileText: 'Choose another file',
    noFileText: 'No file chosen',
    requiredWatchMessage: 'Please watch the entire mandatory video segment before continuing.',
    recording: 'Recording… {time}',
    saving: 'Saving the recording…',
    recorded: 'Recorded ({time}).',
    uploading: 'Uploading…',
    uploadFailed: 'Upload failed: {reason}',
    parseFailed: 'This is not a readable GPX file: {reason}',
    trackSummary: '{points} GPS points · sampled {sampled} · {distance}',
    recordingUnavailable: 'Recording is not available here.',
    microphoneError: 'The microphone could not be used: {reason}',
    microphoneDenied: 'Recording needs access to the microphone.',
    microphoneBlocked: 'Allow the microphone for this app in the settings, then record again.',
    appTooOld: 'Recording needs a newer version of the app.',
    appNotReady: 'The app is not ready yet. Please try again.',
    noVideoUrl: 'No video URL configured.',
} as const;

export type TCustomQuestionText = keyof typeof CUSTOM_QUESTION_TEXTS;

/** Why the host refused a recording before it started; the question shows the matching text. */
export type TRecordingRefusal = 'denied' | 'blocked' | 'appTooOld' | 'appNotReady';

export const RECORDING_REFUSAL_TEXT: Record<TRecordingRefusal, TCustomQuestionText> = {
    denied: 'microphoneDenied',
    blocked: 'microphoneBlocked',
    appTooOld: 'appTooOld',
    appNotReady: 'appNotReady',
};

/** The texts an author can change per question and per language in the Creator. */
export const AUTHOR_TEXTS: Record<'video' | 'gpx' | 'microphone', TCustomQuestionText[]> = {
    video: ['requiredWatchMessage'],
    gpx: ['chooseFileText', 'chooseAnotherFileText', 'noFileText'],
    microphone: ['recordText', 'recordAgainText', 'stopText', 'readyText'],
};

export interface ITextSource {
    getLocalizableStringText?: (name: string) => string;
}

/** Registers a question type's author texts as localizable properties, with the English text as placeholder. */
export function addAuthorTexts(serializer: typeof SerializerType, className: 'video' | 'gpx' | 'microphone'): void {
    for (const name of AUTHOR_TEXTS[className]) {
        if (serializer.getProperty(className, name)) continue;
        serializer.addProperty(className, {
            name,
            isLocalizable: true,
            category: name === 'requiredWatchMessage' ? 'validation' : 'general',
            placeholder: CUSTOM_QUESTION_TEXTS[name],
        });
    }
}

/**
 * A text to show: the author's text in the survey's language (SurveyJS falls
 * back to the default language), else the English text. `{name}` placeholders
 * are filled from `values`.
 */
export function customText(question: ITextSource, key: TCustomQuestionText, values: Record<string, string> = {}): string {
    const authored = question.getLocalizableStringText?.(key) ?? '';
    const text = authored.trim() !== '' ? authored : CUSTOM_QUESTION_TEXTS[key];
    return text.replace(/\{(\w+)\}/g, (match, name: string) => values[name] ?? match);
}
