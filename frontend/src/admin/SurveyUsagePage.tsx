/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The Usage tab: where the survey is used, from the host (pages the caller
 * may open, actions; the others only counted). Built like the Versions tab
 * next to it.
 */

import { useEffect, useState } from 'react';
import { Alert, Stack, Text, Title } from '@mantine/core';

import { getSurvey } from '../api/surveys-admin';
import { HostUsageList } from './HostUsageList';

interface ISurveyUsagePageProps {
    surveyId: number;
}

export function SurveyUsagePage({ surveyId }: ISurveyUsagePageProps): React.ReactElement {
    const [archived, setArchived] = useState<boolean>(false);

    useEffect(() => {
        let current = true;
        getSurvey(surveyId)
            .then((survey) => {
                if (current) setArchived(survey.archived);
            })
            .catch(() => undefined);
        return () => {
            current = false;
        };
    }, [surveyId]);

    return (
        <Stack gap="md">
            <Stack gap={2}>
                <Title order={2} size="h4">Usage</Title>
                <Text size="sm" c="dimmed">
                    The pages that show this survey (in the draft, the published version, or both) and the actions
                    that name it. A section saved before SurveyJS 0.4.0 is listed once the survey is picked again in
                    the page editor.
                </Text>
            </Stack>
            {archived && (
                <Alert color="yellow" title="This survey is archived">
                    No page shows it to participants until it is unarchived in the survey list.
                </Alert>
            )}
            <HostUsageList surveyId={surveyId} />
        </Stack>
    );
}
