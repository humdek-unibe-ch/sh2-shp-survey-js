/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The Usage tab and the delete dialog show where a survey is used through the
 * host's shared list (C7, `IPluginApi.ui.ResourceUsageList`), not a list of
 * the plugin's own: the survey is named by its resource type and id.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MantineProvider } from '@mantine/core';
import type { IPluginApi } from '@selfhelp/shared/plugin-sdk';

import { HostUsageList, SURVEY_RESOURCE_TYPE } from '../src/admin/HostUsageList';
import { setPluginApi } from '../src/runtime/pluginApi';

function render(element: React.ReactElement): string {
    return renderToStaticMarkup(<MantineProvider>{element}</MantineProvider>);
}

describe('HostUsageList', () => {
    afterEach(() => {
        setPluginApi({ pluginId: 'sh2-shp-survey-js' } as unknown as IPluginApi);
    });

    it('asks the host list for the survey by its resource type and id', () => {
        const ResourceUsageList = ({ type, id, warnBeforeDelete }: { type: string; id: number; warnBeforeDelete?: boolean }) => (
            <span data-type={type} data-id={id} data-warn={String(warnBeforeDelete)} />
        );
        setPluginApi({ pluginId: 'sh2-shp-survey-js', ui: { ResourceUsageList } } as unknown as IPluginApi);

        const html = render(<HostUsageList surveyId={25} warnBeforeDelete />);

        expect(SURVEY_RESOURCE_TYPE).toBe('surveyjs_survey');
        expect(html).toContain('data-type="surveyjs_survey"');
        expect(html).toContain('data-id="25"');
        expect(html).toContain('data-warn="true"');
    });

    it('says so on a host without the shared list', () => {
        setPluginApi({ pluginId: 'sh2-shp-survey-js' } as unknown as IPluginApi);

        expect(render(<HostUsageList surveyId={25} />)).toContain('cannot show where the survey is used');
    });
});
