/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

import type { IAdminSurveySummary, IDeletedSurvey } from '../api/surveys-admin';

export type TStateFilter = 'active' | 'archived' | 'all' | 'deleted';

/** The surveys matching the search (name or survey ID) and state, in the server's order (last changed first). */
export function filterSurveys(surveys: IAdminSurveySummary[], search: string, state: TStateFilter): IAdminSurveySummary[] {
    if (state === 'deleted') return [];

    return matching(surveys, search).filter((survey) => state === 'all' || survey.archived === (state === 'archived'));
}

/** The deleted surveys matching the search; they show only under their own state. */
export function filterDeletedSurveys(surveys: IDeletedSurvey[], search: string, state: TStateFilter): IDeletedSurvey[] {
    return state === 'deleted' ? matching(surveys, search) : [];
}

function matching<T extends { name: string; surveyId: string }>(surveys: T[], search: string): T[] {
    const needle = search.trim().toLowerCase();

    return surveys.filter((survey) => needle === '' || survey.name.toLowerCase().includes(needle) || survey.surveyId.toLowerCase().includes(needle));
}
