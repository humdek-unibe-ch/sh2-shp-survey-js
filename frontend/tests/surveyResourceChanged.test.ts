/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { describe, expect, it } from 'vitest';

import { surveyResourceTag, tagsTouchSurvey } from '../src/admin/useSurveyResourceChanged';

describe('survey resource tags', () => {
    it('matches the open survey and ignores another survey', () => {
        expect(surveyResourceTag(12)).toBe('res:surveyjs_survey:12');
        expect(tagsTouchSurvey(['res:surveyjs_survey:12'], 12)).toBe(true);
        expect(tagsTouchSurvey(['res:surveyjs_survey:13'], 12)).toBe(false);
        expect(tagsTouchSurvey(null, 12)).toBe(false);
    });
});
