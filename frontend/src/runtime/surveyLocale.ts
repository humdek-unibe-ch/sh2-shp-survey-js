/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

/**
 * The SurveyJS locale for the host's language: its language part (`de-CH` ->
 * `de`), which is how the Creator keys a survey's translations and how SurveyJS
 * names its own UI strings. Null when the host does not say (the survey then
 * keeps its default language).
 */
export function surveyLocaleOf(hostLocale: unknown): string | null {
    if (typeof hostLocale !== 'string') return null;
    const language = hostLocale.trim().split(/[-_]/)[0]?.toLowerCase() ?? '';
    return /^[a-z]{2,3}$/.test(language) ? language : null;
}
