/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/** The comparison dialog speaks in sentences, pages, questions and property names, not JSON paths. */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MantineProvider } from '@mantine/core';

import { VersionComparison } from '../src/admin/VersionComparison';
import { compareDefinitions, summarizeSentences } from '../src/admin/versionChanges';

function parse(html: string): Document {
    return new DOMParser().parseFromString(html, 'text/html');
}

function render(older: Record<string, unknown>, newer: Record<string, unknown>): string {
    const changes = compareDefinitions(older, newer, { typeLabel: (type) => ({ text: 'Single-Line Input' })[type] ?? type });
    return renderToStaticMarkup(
        <MantineProvider>
            <VersionComparison
                changes={changes}
                summary={summarizeSentences(changes, 'Version 3')}
                olderDefinition={older}
                newerDefinition={newer}
            />
        </MantineProvider>,
    );
}

describe('VersionComparison', () => {
    it('starts with plain sentences, then names the page, the question with its type name and the property', () => {
        const older = { pages: [{ name: 'p1', title: 'Intro', elements: [{ type: 'text', name: 'nick', title: 'Nickname', isRequired: false }] }] };
        const newer = { pages: [{ name: 'p1', title: 'Intro', elements: [{ type: 'text', name: 'nick', title: 'Your nickname', isRequired: true }] }] };

        const html = render(older, newer);

        expect(html).toContain('What changed');
        expect(html).toContain('Version 3 changed the title of “Your nickname” and made it required.');
        expect(html).toContain('Page 1: “Intro”');
        expect(html).toContain('Question “Your nickname” (Single-Line Input)');
        expect(html).toContain('Is required');
        expect(html).toContain('Nickname');
        expect(html).not.toContain('pages[0]');
        expect(html.indexOf('What changed')).toBeLessThan(html.indexOf('Page 1: “Intro”'));
    });

    it('gives the page no badge when only its questions changed', () => {
        const older = { pages: [{ name: 'p1', title: 'Intro', elements: [{ type: 'text', name: 'q', title: 'A' }] }] };
        const newer = { pages: [{ name: 'p1', title: 'Intro', elements: [{ type: 'text', name: 'q', title: 'B' }] }] };
        const html = render(older, newer);
        // The page heading closes right after its title: no badge next to it.
        expect(html).toContain('Page 1: “Intro”</p></div>');
        expect(html).toContain('Changed');
    });

    it('says identical versions are the same and still offers the technical details', () => {
        const same = { pages: [] };
        const html = render(same, same);
        expect(html).toContain('These two versions are the same.');
        expect(html).toContain('Technical details (JSON)');
        expect(html).not.toContain('Show JSON');
    });

    it('shows translations once, one expandable entry per language with a kind badge, the language and a count', () => {
        const older = { pages: [{ name: 'p1', elements: [
            { type: 'text', name: 'a', title: 'A' },
            { type: 'text', name: 'b', title: 'B' },
        ] }] };
        const newer = { pages: [{ name: 'p1', elements: [
            { type: 'text', name: 'a', title: { default: 'A', de: 'A-de' } },
            { type: 'text', name: 'b', title: { default: 'B', de: 'B-de' } },
        ] }] };

        const html = render(older, newer);
        const controls = [...parse(html).querySelectorAll('.mantine-Accordion-control')].map((control) => control.textContent);

        expect(html).toContain('Translations');
        expect(controls).toEqual(['AddedGerman2 texts']);
        expect(html).toContain('A-de');
        expect(html).not.toContain('Page 1');
    });

    it('groups the texts of a language by place: each place heading once, rows with the text label and the translation', () => {
        const older = { pages: [{ name: 'p1', title: 'About you', elements: [
            { type: 'text', name: 'mood', title: 'Mood', description: 'How?' },
            { type: 'radiogroup', name: 'colour', title: 'Favourite colour', choices: [{ value: 'red', text: 'Red' }] },
        ] }] };
        const newer = { pages: [{ name: 'p1', title: { default: 'About you', de: 'Über Sie' }, elements: [
            { type: 'text', name: 'mood', title: { default: 'Mood', de: 'Stimmung' }, description: { default: 'How?', de: 'Wie?' } },
            { type: 'radiogroup', name: 'colour', title: 'Favourite colour', choices: [{ value: 'red', text: { default: 'Red', de: 'rot' } }] },
        ] }] };

        const doc = parse(render(older, newer));
        const panel = doc.querySelector('.mantine-Accordion-panel')!;
        const text = panel.textContent ?? '';

        for (const place of ['Page “About you”', 'Question “Mood”', 'Question “Favourite colour”']) {
            expect(text.split(place).length - 1).toBe(1);
        }
        // The question's type name sits next to its heading.
        expect(text).toContain('Question “Mood”Single-Line Input');
        expect(text).toContain('TitleStimmung');
        expect(text).toContain('DescriptionWie?');
        expect(text).toContain('Choices › “red”rot');
        // A language that is only added says so once in its header; the rows carry no bars.
        expect(panel.innerHTML).not.toContain('green');
        expect(panel.innerHTML).not.toContain('-filled');
        expect(panel.textContent).not.toContain('Added:');
        // No row repeats where it is.
        expect(text).not.toContain('Question “Mood” –');
        expect(text).not.toContain('Question “Favourite colour” –');
        expect(panel.querySelectorAll('.mantine-Divider-root')).toHaveLength(2);
        expect(doc.querySelector('.mantine-Accordion-control')!.textContent).toBe('AddedGerman4 texts');
    });

    it('shows both counts for a mixed language, marks each row by its kind, and a changed text as struck-through Before → After', () => {
        const older = { pages: [{ name: 'p1', elements: [
            { type: 'text', name: 'a', title: { default: 'A', de: 'Alt' } },
            { type: 'text', name: 'b', title: 'B' },
        ] }] };
        const newer = { pages: [{ name: 'p1', elements: [
            { type: 'text', name: 'a', title: { default: 'A', de: 'Neu' } },
            { type: 'text', name: 'b', title: { default: 'B', de: 'B-de' } },
        ] }] };

        const doc = parse(render(older, newer));
        const panel = doc.querySelector('.mantine-Accordion-panel')!;

        expect(doc.querySelector('.mantine-Accordion-control')!.textContent).toBe('AddedChangedGerman1 added1 changed');
        expect(panel.textContent).toContain('Before: Alt→After: Neu');
        const struck = [...panel.querySelectorAll<HTMLElement>('[style*="line-through"]')];
        expect(struck.map((element) => element.textContent)).toEqual(['Before: Alt']);
        // A language with added and changed texts marks every row: the changed one blue, the added one green.
        expect(panel.innerHTML.split('--mantine-color-blue-filled').length - 1).toBe(1);
        expect(panel.innerHTML.split('--mantine-color-green-filled').length - 1).toBe(1);
        expect(panel.textContent).toContain('Added: B-de');
    });

    it('shows the JSON as a line diff: removed lines with −, added lines with +, long unchanged stretches folded', () => {
        const elements = Array.from({ length: 10 }, (_, i) => ({ type: 'text', name: `q${i}` }));
        const older = { title: 'Old title', pages: [{ name: 'p1', elements }] };
        const newer = { title: 'New title', pages: [{ name: 'p1', elements }], showProgressBar: true };

        const doc = parse(render(older, newer));
        const block = doc.querySelector('[role="region"][aria-label="Changed lines of the JSON definition, older to newer"]')!;
        const lines = [...block.querySelectorAll('div > div')].map((line) => line.textContent);

        expect(lines).toContain('−  "title": "Old title",');
        expect(lines).toContain('+  "title": "New title",');
        expect(lines).toContain('+  "showProgressBar": true');
        expect(block.querySelector('button')!.textContent).toMatch(/^… \d+ unchanged lines \(show\)$/);
        expect(block.innerHTML).toContain('--mantine-color-red-light');
        expect(block.innerHTML).toContain('--mantine-color-green-light');
        expect(doc.body.textContent).not.toContain('Older version');
    });
});
