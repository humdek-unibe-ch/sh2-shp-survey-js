/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The Versions tab lists what an editor cares about (revision, date, who
 * published). The stored definition hash is internal and is not shown.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MantineProvider } from '@mantine/core';

import { SurveyVersionsPage } from '../src/admin/SurveyVersionsPage';

const HASH = 'a3f1c9d2e47b8a60b5d1c2e3f4a5968778695a4b3c2d1e0f9a8b7c6d5e4f3a2b';

vi.mock('../src/api/surveys-admin', () => ({
    listVersions: vi.fn(async () => [
        { id: 9, revision: 3, createdAt: '2026-12-01T10:00:00+00:00', createdBy: { id: 8, name: 'Ben Editor', email: null }, definitionSha256: HASH },
        { id: 8, revision: 2, createdAt: '2026-11-30T10:00:00+00:00', createdBy: { id: 5, name: 'Ada Admin', email: 'ada@example.test' }, definitionSha256: HASH },
        { id: 7, revision: 1, createdAt: '2026-11-30T09:00:00+00:00', createdBy: { id: 4, name: '', email: null }, definitionSha256: HASH },
        { id: 6, revision: 0, createdAt: '2026-11-29T10:00:00+00:00', createdBy: null, definitionSha256: HASH },
    ]),
    getVersion: vi.fn(),
    restoreVersion: vi.fn(),
}));

describe('SurveyVersionsPage list', () => {
    afterEach(() => {
        document.body.innerHTML = '';
        vi.unstubAllGlobals();
    });

    it('shows revision and author but no definition hash column', async () => {
        vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
        const host = document.createElement('div');
        document.body.appendChild(host);
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        const root = createRoot(host);
        await act(async () => {
            root.render(<MantineProvider><SurveyVersionsPage surveyId={3} currentRevision={2} /></MantineProvider>);
        });

        const headers = Array.from(host.querySelectorAll('th')).map((th) => th.textContent);
        expect(headers).toContain('By');
        expect(headers).not.toContain('SHA-256');
        expect(host.textContent).toContain('v2');
        expect(host.textContent).not.toContain(HASH.slice(0, 12));

        await act(async () => root.unmount());
    });

    it('shows the author as name with the email under it, and only what the host sent', async () => {
        vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
        const host = document.createElement('div');
        document.body.appendChild(host);
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        const root = createRoot(host);
        await act(async () => {
            root.render(<MantineProvider><SurveyVersionsPage surveyId={3} currentRevision={3} /></MantineProvider>);
        });

        const authorCells = Array.from(host.querySelectorAll('tbody tr')).map((row) => row.querySelectorAll('td')[3]);
        expect(authorCells[0]?.textContent).toBe('Ben Editor');
        expect(authorCells[1]?.textContent).toBe('Ada Adminada@example.test');
        expect(authorCells[1]?.querySelectorAll('p')[1]?.textContent).toBe('ada@example.test');
        expect(authorCells[2]?.textContent).toBe('user #4');
        expect(authorCells[3]?.textContent).toBe('System');

        await act(async () => root.unmount());
    });
});
