/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * F221: the web runtime draws CMS HTML only through the host sanitizer
 * (`api.sanitizeHtml`); the SDK forbids a sanitizer bundled in the web part.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MantineProvider } from '@mantine/core';
import type { IPluginApi } from '@selfhelp/shared/plugin-sdk';

import { MessageHtml } from '../src/runtime/SurveyRuntime';
import { setPluginApi } from '../src/runtime/pluginApi';

const CLOSED_LABEL = '<b>Zu</b><img src=x onerror=alert(1)>';

/** Stands in for the host's DOMPurify in this test only: keeps the markup, drops scripts and event handlers. */
function testSanitizer(html: string): string {
    const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
    doc.querySelectorAll('script').forEach((element) => element.remove());
    doc.body.querySelectorAll('*').forEach((element) => {
        for (const attribute of Array.from(element.attributes)) {
            if (attribute.name.toLowerCase().startsWith('on')) element.removeAttribute(attribute.name);
        }
    });
    return doc.body.innerHTML;
}

function draw(html: string): HTMLElement {
    const container = document.createElement('div');
    container.innerHTML = renderToStaticMarkup(
        <MantineProvider>
            <MessageHtml html={html} />
        </MantineProvider>,
    );
    return container;
}

describe('MessageHtml', () => {
    afterEach(() => setPluginApi(null as unknown as IPluginApi));

    it('host sanitizer is used', () => {
        const sanitizeHtml = vi.fn(testSanitizer);
        setPluginApi({ pluginId: 'sh2-shp-survey-js', sanitizeHtml } as unknown as IPluginApi);

        const container = draw(CLOSED_LABEL);

        expect(sanitizeHtml).toHaveBeenCalledWith(CLOSED_LABEL, 'inline');
        const bold = container.querySelector('b');
        expect(bold).not.toBeNull();
        expect(bold?.textContent).toBe('Zu');
        expect(container.querySelector('img')).not.toBeNull();
        expect(container.querySelector('[onerror]')).toBeNull();
    });

    it('draws nothing without the host', () => {
        setPluginApi({ pluginId: 'sh2-shp-survey-js' } as unknown as IPluginApi);

        const container = draw(CLOSED_LABEL);

        expect(container.querySelector('b')).toBeNull();
        expect(container.querySelector('img')).toBeNull();
        expect(container.querySelector('div')?.innerHTML).toBe('');
    });
});
