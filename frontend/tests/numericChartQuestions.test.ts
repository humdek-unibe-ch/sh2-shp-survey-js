/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { describe, expect, it } from 'vitest';
import { ComponentCollection, Model } from 'survey-core';
import * as analytics from 'survey-analytics';

import {
    questionsWithChartableAnswers,
    type IChartLibrary,
} from '../src/admin/dashboard/numericChartQuestions';

const library = analytics as unknown as IChartLibrary;

// Same shape as `custom-questions/video.ts`: a component over an expression question.
if (!ComponentCollection.Instance.getCustomQuestionByName('qa-video')) {
    ComponentCollection.Instance.add({
        name: 'qa-video',
        questionJSON: { type: 'expression', displayStyle: 'none' },
    });
}

const definition = {
    elements: [
        { type: 'text', name: 'age', inputType: 'number' },
        { type: 'text', name: 'name' },
        { type: 'rating', name: 'mood' },
        { type: 'expression', name: 'total', expression: '{age} * 2' },
        { type: 'radiogroup', name: 'pick', choices: ['a', 'b'] },
        { type: 'qa-video', name: 'clip' },
    ],
};

function names(rows: Array<Record<string, unknown>>): string[] {
    const questions = new Model(definition).getAllQuestions();
    return questionsWithChartableAnswers(questions, rows, library).map((q) => q.name);
}

const videoAnswer = { url: 'https://example.test/a.mp4', startTime: 0, endTime: 9, watched: true };

describe('questionsWithChartableAnswers', () => {
    it('leaves out number-chart questions that have no numeric answer', () => {
        expect(names([{ name: 'x', pick: 'a' }, { age: '', total: null }])).toEqual(['name', 'mood', 'pick']);
    });

    it('leaves out a custom component over an expression question whose answers are objects', () => {
        expect(names([{ clip: videoAnswer }])).not.toContain('clip');
        expect(names([])).not.toContain('clip');
    });

    it('treats a non-numeric answer as no answer', () => {
        expect(names([{ age: 'abc' }])).not.toContain('age');
    });

    it('keeps a number question with a numeric answer, also as a string', () => {
        expect(names([{ age: '42' }])).toContain('age');
        expect(names([{ total: 0 }])).toContain('total');
    });

    it('never leaves out rating, text or choice questions', () => {
        expect(names([])).toEqual(['name', 'mood', 'pick']);
    });

    it('is needed: the library range without numeric answers is the NaN and -2e308 bullet axis', async () => {
        const clip = new Model(definition).getQuestionByName('clip');
        const stats = (await new analytics.NumberModel(clip as never, [{ clip: videoAnswer }]).getCalculatedValues()) as unknown as {
            data: number[][];
            values: string[];
        };
        const [, min, max] = stats.data[0];
        expect(stats.values).toEqual(['average', 'min', 'max', 'count']);
        expect(min).toBe(Number.MAX_VALUE);
        expect(max).toBe(-Number.MAX_VALUE);
    });
});
