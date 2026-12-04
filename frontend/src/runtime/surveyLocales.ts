/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import type { setupLocale as TSetupLocale } from 'survey-core';
import { frenchSurveyStrings } from 'survey-core/i18n/french';
import { germanSurveyStrings } from 'survey-core/i18n/german';
import { italianSurveyStrings } from 'survey-core/i18n/italian';

/**
 * Registers SurveyJS's own words (Next, Complete, the required-field message)
 * in the languages the plugin's built-in texts cover (`custom-questions/texts.ts`).
 * English ships with survey-core. The caller passes its survey-core's
 * `setupLocale`, so the words land in the copy that draws the survey; a bare
 * `import 'survey-core/i18n/german'` is dropped by the WebView bundle.
 */
export function registerSurveyLocales(setupLocale: typeof TSetupLocale): void {
    setupLocale({ localeCode: 'de', strings: germanSurveyStrings, nativeName: 'deutsch', englishName: 'German' });
    setupLocale({ localeCode: 'fr', strings: frenchSurveyStrings, nativeName: 'français', englishName: 'French' });
    setupLocale({ localeCode: 'it', strings: italianSurveyStrings, nativeName: 'italiano', englishName: 'Italian' });
}
