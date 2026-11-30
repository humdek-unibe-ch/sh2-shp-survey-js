/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

import { describe, expect, it } from 'vitest';
import { ComponentCollection, Model, Serializer } from 'survey-core';
import { registerGpxQuestion } from '../src/custom-questions/gpx';
import { registerMicrophoneQuestion } from '../src/custom-questions/microphone';
import { registerVideoQuestion } from '../src/custom-questions/video';

/**
 * The plugin's question types keep the settings an author gives them in the
 * survey JSON (the video's address, the GPX sampling, the recording length).
 * A property added before its component exists is dropped by SurveyJS, so a
 * video showed "No video URL configured" on web and in the app.
 */
describe('plugin question settings', () => {
    registerVideoQuestion({ componentCollection: ComponentCollection, serializer: Serializer });
    registerGpxQuestion({ componentCollection: ComponentCollection, serializer: Serializer });
    registerMicrophoneQuestion({ componentCollection: ComponentCollection, serializer: Serializer });

    it('reads each setting from the survey definition', () => {
        const model = new Model({
            elements: [
                { type: 'video', name: 'clip', videoUrl: 'https://example.org/clip.mp4', startTime: 3 },
                { type: 'gpx', name: 'track', maxSampledPoints: 40 },
                { type: 'microphone', name: 'voice', maxDurationSeconds: 15 },
            ],
        });
        const setting = (question: string, name: string): unknown =>
            (model.getQuestionByName(question) as unknown as { getPropertyValue: (n: string) => unknown }).getPropertyValue(name);

        expect(setting('clip', 'videoUrl')).toBe('https://example.org/clip.mp4');
        expect(setting('clip', 'startTime')).toBe(3);
        expect(setting('track', 'maxSampledPoints')).toBe(40);
        expect(setting('voice', 'maxDurationSeconds')).toBe(15);
    });

    it('keeps the settings when the survey is saved again', () => {
        const model = new Model({ elements: [{ type: 'video', name: 'clip', videoUrl: 'https://example.org/clip.mp4' }] });
        expect(JSON.stringify(model.toJSON())).toContain('"videoUrl":"https://example.org/clip.mp4"');
    });
});
