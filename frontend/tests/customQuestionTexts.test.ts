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
 * Rule: text shown to participants is translated, never fixed English in the
 * client. The plugin questions' button labels and hints are localizable
 * properties an author edits per language in the Creator (like a title); when
 * empty, the built-in text in the survey's language is shown.
 */
describe('plugin question texts', () => {
    registerVideoQuestion({ componentCollection: ComponentCollection, serializer: Serializer });
    registerGpxQuestion({ componentCollection: ComponentCollection, serializer: Serializer });
    registerMicrophoneQuestion({ componentCollection: ComponentCollection, serializer: Serializer });

    type TQuestion = Parameters<typeof mountMicrophoneQuestion>[1];

    const surveyWith = (voice: Record<string, unknown> = {}): Model =>
        new Model({ elements: [{ type: 'microphone', name: 'voice', ...voice }, { type: 'gpx', name: 'track' }] });

    it('offers every author text as a localizable property in the Creator', () => {
        for (const [type, names] of Object.entries(AUTHOR_TEXTS)) {
            for (const name of names) {
                expect(Serializer.findProperty(type, name)?.isLocalizable, `${type}.${name}`).toBe(true);
            }
        }
    });

    it('shows the author text in the survey language, the default text in a language without one', () => {
        const model = surveyWith({ recordText: { default: 'Start', de: 'Los' } });
        const voice = model.getQuestionByName('voice') as unknown as TQuestion;

        expect(customText(voice, 'recordText')).toBe('Start');
        model.locale = 'de';
        expect(customText(voice, 'recordText')).toBe('Los');
        model.locale = 'fr';
        expect(customText(voice, 'recordText')).toBe('Start');
    });

    it('falls back to the built-in translation, and to English for a language it does not have', () => {
        const model = surveyWith();
        const voice = model.getQuestionByName('voice') as unknown as TQuestion;

        expect(customText(voice, 'stopText')).toBe('Stop');
        model.locale = 'de';
        expect(customText(voice, 'stopText')).toBe('Stopp');
        expect(customText(voice, 'recording', { time: '0:03' })).toBe('Aufnahme läuft… 0:03');
        model.locale = 'pt';
        expect(customText(voice, 'stopText')).toBe('Stop');
    });

    it('keeps the translations when the survey is saved again', () => {
        const model = surveyWith({ stopText: { default: 'Halt', it: 'Basta' } });
        const saved = model.toJSON() as { pages: Array<{ elements: Array<Record<string, unknown>> }> };

        expect(saved.pages[0]?.elements[0]?.stopText).toEqual({ default: 'Halt', it: 'Basta' });
    });

    it('draws the recorder and the GPX picker in the survey language', async () => {
        const model = surveyWith();
        model.locale = 'de';
        const voice = model.getQuestionByName('voice') as unknown as TQuestion;
        const track = model.getQuestionByName('track') as unknown as Parameters<typeof mountGpxQuestion>[1];
        const upload = (): Promise<never> => Promise.reject(new Error('not used'));
        const recorder = document.createElement('div');
        const picker = document.createElement('div');

        await mountMicrophoneQuestion(recorder, voice, { uploadFile: upload, setAnswer: () => undefined });
        await mountGpxQuestion(picker, track, { uploadFile: upload, setAnswer: () => undefined });

        expect([...recorder.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Aufnehmen', 'Stopp']);
        expect(recorder.querySelector('[role="status"]')?.textContent).toBe('Bereit zur Aufnahme.');
        expect(picker.querySelector('button')?.textContent).toBe('GPX-Datei wählen');
        expect(picker.textContent).toContain('Keine Datei gewählt');
    });

    it('shows the translated reason when the app refuses the microphone', async () => {
        const model = surveyWith();
        model.locale = 'de';
        const voice = model.getQuestionByName('voice') as unknown as TQuestion;
        const recorder = document.createElement('div');

        await mountMicrophoneQuestion(recorder, voice, {
            uploadFile: () => Promise.reject(new Error('not used')),
            setAnswer: () => undefined,
            prepare: () => Promise.resolve('blocked'),
        });
        recorder.querySelector('button')?.click();
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(recorder.querySelector('[role="status"]')?.textContent).toBe(
            'Erlauben Sie das Mikrofon für diese App in den Einstellungen und nehmen Sie dann erneut auf.',
        );
    });
});
