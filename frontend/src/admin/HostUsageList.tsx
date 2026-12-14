/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Where a survey is used, drawn by the host's shared where-used list
 * (`IPluginApi.ui.ResourceUsageList`, C7): the pages that place it (draft or
 * published) and the actions that name it; places the caller may not open are
 * only counted. One look for every plugin item (rule 12.2).
 */

import { Text } from '@mantine/core';

import { getPluginApi } from '../runtime/pluginApi';

/** The resource type surveys are registered under (`lookups.extends` of `resourceTypes`). */
export const SURVEY_RESOURCE_TYPE = 'surveyjs_survey';

interface IHostUsageListProps {
    surveyId: number;
    /** Before a delete: the host adds a warning when the survey is still used. */
    warnBeforeDelete?: boolean;
}

type TResourceUsageList = React.ComponentType<{ type: string; id: number; warnBeforeDelete?: boolean }>;

export function HostUsageList({ surveyId, warnBeforeDelete = false }: IHostUsageListProps): React.ReactElement {
    const List = getPluginApi()?.ui?.ResourceUsageList as TResourceUsageList | undefined;
    if (List === undefined) {
        return (
            <Text size="sm" c="dimmed">
                This TPF Workbench version cannot show where the survey is used.
            </Text>
        );
    }

    return <List type={SURVEY_RESOURCE_TYPE} id={surveyId} warnBeforeDelete={warnBeforeDelete} />;
}
