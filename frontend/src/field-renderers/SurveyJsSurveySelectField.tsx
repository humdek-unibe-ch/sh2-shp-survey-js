/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * `select-survey-js` field-type editor.
 *
 * Contributed to the host CMS section-field editor through the plugin
 * SDK's `fieldRenderers` extension point (introduced in pluginApiVersion
 * 1.1). The host's `FieldRenderer` looks up the renderer by field type
 * and mounts this component for any field whose
 * `fields.type = 'select-survey-js'`. The migration in
 * `backend/src/Migrations/Version20260522063620.php` seeds the field type
 * and links it to the survey field (`survey_id`, renamed from `survey-js`
 * and `survey_js`) on the `surveyjs` style.
 *
 * The picker hits the plugin's own admin API through the host's
 * Next.js BFF proxy (`/api/admin/plugins/sh2-shp-survey-js/surveys`),
 * which forwards to `/cms-api/v1/admin/plugins/sh2-shp-survey-js/surveys`
 * on the Symfony backend. The value persisted on the section field is
 * the survey's id: the host checks on save that the editor may view that
 * survey (`resourceFields`, C8). A section saved before the change holds the
 * public key (`SV_...`); the picker swaps it for the id when it opens, so the
 * next save passes the check.
 */

import { useEffect, useState } from 'react';
import { Select } from '@mantine/core';
import type { IPluginFieldRendererProps } from '@selfhelp/shared/plugin-sdk';

import { listSurveys, type IAdminSurveySummary } from '../api/surveys-admin';

export function SurveyJsSurveySelectField({
    fieldId,
    value,
    onChange,
    disabled,
}: IPluginFieldRendererProps): React.ReactElement {
    const [surveys, setSurveys] = useState<IAdminSurveySummary[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const [localValue, setLocalValue] = useState<string>('');

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        listSurveys()
            .then((data) => {
                if (cancelled) return;
                setSurveys(data.items);
                setError(null);
            })
            .catch((err: Error) => {
                if (!cancelled) setError(err.message);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        const selected = surveys.find((survey) => String(survey.id) === value || survey.surveyId === value);
        const id = selected ? String(selected.id) : '';
        setLocalValue(id);
        // An old section names the survey by its key: store the id instead.
        if (selected && value !== id) {
            onChange(id);
        }
    }, [value, surveys, onChange]);

    return (
        <Select
            key={fieldId}
            // Archived surveys take no answers, so they are not offered; one the
            // section already shows stays, marked, so the editor sees why it is empty.
            data={surveys
                .filter((survey) => !survey.archived || String(survey.id) === localValue)
                .map((survey) => ({
                    value: String(survey.id),
                    label: `${survey.name} (${survey.surveyId})${survey.archived ? ' · archived' : survey.currentRevision ? ` · v${survey.currentRevision}` : ' · draft only'}`,
                }))}
            value={localValue}
            onChange={(next) => {
                const nextValue = next ?? '';
                setLocalValue(nextValue);
                onChange(nextValue);
            }}
            placeholder={error ? 'Could not load surveys' : 'Search and select a SurveyJS survey...'}
            searchable
            clearable
            disabled={disabled || loading}
            error={error ?? undefined}
            nothingFoundMessage={loading ? 'Loading surveys...' : 'No surveys found'}
        />
    );
}
