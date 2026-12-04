/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * survey-analytics draws number questions (gauge / bullet) from the min and
 * max of the numeric answers, starting from `Number.MAX_VALUE` and
 * `-Number.MAX_VALUE`. With no numeric answer those start values stay, and
 * the bullet chart shows `NaN` and `-2e308` on its axis. The panel has no
 * per-question setting to hide the chart type, so a question drawn as a
 * number chart without a numeric answer is left out of the charts.
 *
 * Which questions are drawn as number charts is asked from the library
 * (`VisualizerFactory`), the way the panel resolves them. That includes
 * custom components built on an expression question, such as `video`, whose
 * answers are objects.
 */

export interface IChartQuestion {
    name: string;
    valueName?: string;
    getType: () => string;
    getDynamicType?: () => string;
}

export interface IChartLibrary {
    NumberModel: unknown;
    VisualizerFactory: {
        getVisualizerCreatorsByQuestion: (question: never) => Array<{ creator: unknown }>;
    };
}

export function usesNumberChart(library: IChartLibrary, question: IChartQuestion): boolean {
    // Rating questions are not checked: their gauge and bullet range comes
    // from the rate values, not from the answers.
    if (question.getType() === 'rating' || question.getDynamicType?.() === 'rating') return false;
    return library.VisualizerFactory.getVisualizerCreatorsByQuestion(question as never).some(
        ({ creator }) => creator === library.NumberModel,
    );
}

function hasNumericAnswer(question: IChartQuestion, rows: Array<Record<string, unknown>>): boolean {
    const key = question.valueName || question.name;
    return rows.some((row) => {
        const answer = row[key];
        if (typeof answer === 'number') return Number.isFinite(answer);
        return typeof answer === 'string' && answer.trim() !== '' && Number.isFinite(Number(answer));
    });
}

export function questionsWithChartableAnswers<T extends IChartQuestion>(
    questions: T[],
    rows: Array<Record<string, unknown>>,
    library: IChartLibrary,
): T[] {
    return questions.filter(
        (question) => !usesNumberChart(library, question) || hasNumericAnswer(question, rows),
    );
}
