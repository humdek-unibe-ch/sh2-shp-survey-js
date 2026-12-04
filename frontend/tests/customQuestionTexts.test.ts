/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

import { describe, expect, it } from 'vitest';
import { ComponentCollection, Model, Serializer } from 'survey-core';
import { registerGpxQuestion, mountGpxQuestion } from '../src/custom-questions/gpx';
import { registerMicrophoneQuestion, mountMicrophoneQuestion } from '../src/custom-questions/microphone';
import { registerVideoQuestion } from '../src/custom-questions/video';
import { AUTHOR_TEXTS, customText } from '../src/custom-questions/texts';

/**
 * The plugin questions' button labels and hints are localizable properties:
 * the author translates them in the Creator's Translation tab like any title,
 * and the survey shows them in the page's language. Without a text of the
 * author's, the English one is shown.
 */
describe('plugin question texts', () => {
    registerVideoQuestion({ componentCollection: ComponentCollection, serializer: Serializer });
    registerGpxQuestion({ componentCollection: ComponentCollection, serializer: Serializer });
    registerMicrophoneQuestion({ componentCollection: ComponentCollection, serializer: Serializer });

    type TQuestion = Parameters<typeof mountMicrophoneQuestion>[1];
    const translated = { recordText: { default: 'Record', de: 'Aufnehmen' }, stopText: { default: 'Stop', de: 'Stopp' } };

    const surveyWith = (voice: Record<string, unknown> = {}, track: Record<string, unknown> = {}): Model =>
        new Model({ elements: [{ type: 'microphone', name: 'voice', ...voice }, { type: 'gpx', name: 'track', ...track }] });

    it('offers every author text as a localizable property in the Creator', () => {
        for (const [type, names] of Object.entries(AUTHOR_TEXTS)) {
            for (const name of names) {
                expect(Serializer.findProperty(type, name)?.isLocalizable, `${type}.${name}`).toBe(true);
            }
        }
    });

    it("shows the author's translation in the survey language, the default text in a language without one", () => {
        const model = surveyWith(translated);
        const voice = model.getQuestionByName('voice') as unknown as TQuestion;

        expect(customText(voice, 'recordText')).toBe('Record');
        model.locale = 'de';
        expect(customText(voice, 'recordText')).toBe('Aufnehmen');
        model.locale = 'fr';
        expect(customText(voice, 'recordText')).toBe('Record');
    });

    it('shows the English text when the author wrote none', () => {
        const model = surveyWith();
        model.locale = 'de';
        const voice = model.getQuestionByName('voice') as unknown as TQuestion;

        expect(customText(voice, 'stopText')).toBe('Stop');
        expect(customText(voice, 'recording', { time: '0:03' })).toBe('Recording… 0:03');
    });

    it('keeps the translations when the survey is saved again', () => {
        const model = surveyWith(translated);
        const saved = model.toJSON() as { pages: Array<{ elements: Array<Record<string, unknown>> }> };

        expect(saved.pages[0]?.elements[0]?.stopText).toEqual({ default: 'Stop', de: 'Stopp' });
    });

    it("draws the recorder and the GPX picker with the author's texts in the survey language", async () => {
        const model = surveyWith(translated, { chooseFileText: { default: 'Choose a GPX file', de: 'GPX-Datei wählen' } });
        model.locale = 'de';
        const voice = model.getQuestionByName('voice') as unknown as TQuestion;
        const track = model.getQuestionByName('track') as unknown as Parameters<typeof mountGpxQuestion>[1];
        const upload = (): Promise<never> => Promise.reject(new Error('not used'));
        const recorder = document.createElement('div');
        const picker = document.createElement('div');

        await mountMicrophoneQuestion(recorder, voice, { uploadFile: upload, setAnswer: () => undefined });
        await mountGpxQuestion(picker, track, { uploadFile: upload, setAnswer: () => undefined });

        expect([...recorder.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Aufnehmen', 'Stopp']);
        expect(picker.querySelector('button')?.textContent).toBe('GPX-Datei wählen');
    });

    it('explains why the app refused the microphone', async () => {
        const voice = surveyWith().getQuestionByName('voice') as unknown as TQuestion;
        const recorder = document.createElement('div');

        await mountMicrophoneQuestion(recorder, voice, {
            uploadFile: () => Promise.reject(new Error('not used')),
            setAnswer: () => undefined,
            prepare: () => Promise.resolve('blocked'),
        });
        recorder.querySelector('button')?.click();
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(recorder.querySelector('[role="status"]')?.textContent).toBe(
            'Allow the microphone for this app in the settings, then record again.',
        );
    });
});
