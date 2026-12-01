/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

import { describe, expect, it } from 'vitest';

import { compareDefinitions, formatValue, isLocalizedValue, olderFirst, summarizeSentences } from '../src/admin/versionChanges';

const survey = (...pages: unknown[]): Record<string, unknown> => ({ pages });
const page = (name: string, elements: unknown[], extra: Record<string, unknown> = {}): Record<string, unknown> => ({ name, elements, ...extra });
const q = (name: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ type: 'text', name, ...extra });

describe('comparing two versions in editor terms', () => {
    it('reports nothing for identical definitions', () => {
        const definition = survey(page('p1', [q('q1', { title: 'Nickname' })]));
        const result = compareDefinitions(definition, structuredClone(definition));
        expect(result.hasChanges).toBe(false);
        expect(summarizeSentences(result, 'Version 2')).toEqual({ sentences: [], more: 0 });
    });

    it('lists an added question on its page with its title and type', () => {
        const older = survey(page('p1', [q('q1')]), page('p2', []));
        const newer = survey(page('p1', [q('q1')]), page('p2', [q('nick', { title: 'Your nickname' })]));
        const result = compareDefinitions(older, newer);
        expect(result.pages).toHaveLength(1);
        expect(result.pages[0]).toMatchObject({ position: 2, status: 'unchanged' });
        expect(result.pages[0]!.questions).toEqual([
            expect.objectContaining({ title: 'Your nickname', type: 'text', status: 'added', name: 'nick', page: 'p2' }),
        ]);
    });

    it('lists a removed question on the page it was on, falling back to the name for the title', () => {
        const older = survey(page('p1', [q('a'), { type: 'checkbox', name: 'b' }]));
        const newer = survey(page('p1', [q('a')]));
        const [entry] = compareDefinitions(older, newer).pages[0]!.questions;
        expect(entry).toMatchObject({ title: 'b', type: 'checkbox', status: 'removed' });
    });

    it('reports a renamed title as one property change with readable old and new values', () => {
        const older = survey(page('p1', [q('q', { title: 'Old title', isRequired: false })]));
        const newer = survey(page('p1', [q('q', { title: 'New title', isRequired: true })]));
        const [question] = compareDefinitions(older, newer).pages[0]!.questions;
        expect(question!.title).toBe('New title');
        expect(question!.changes.map((c) => [c.property, c.oldValue.text, c.newValue.text])).toEqual([
            ['title', 'Old title', 'New title'],
            ['isRequired', 'No', 'Yes'],
        ]);
    });

    it('uses the injected labeler for property names and humanizes unknown ones otherwise', () => {
        const older = survey(page('p1', [q('q', { visibleIf: '{a} = 1' })]));
        const newer = survey(page('p1', [q('q', { visibleIf: '{a} = 2' })]));
        const labeled = compareDefinitions(older, newer, { labelFor: (type, property) => `${type}:${property}` });
        expect(labeled.pages[0]!.questions[0]!.changes[0]!.label).toBe('text:visibleIf');
        expect(compareDefinitions(older, newer).pages[0]!.questions[0]!.changes[0]!.label).toBe('Visible if');
    });

    it('shows choices as lists', () => {
        const older = survey(page('p1', [{ type: 'radiogroup', name: 'q', choices: ['a', 'b'] }]));
        const newer = survey(page('p1', [{ type: 'radiogroup', name: 'q', choices: [{ value: 'a', text: 'Alpha' }, 'b', 'c'] }]));
        const [change] = compareDefinitions(older, newer).pages[0]!.questions[0]!.changes;
        expect(change!.oldValue.items).toEqual(['a', 'b']);
        expect(change!.newValue.items).toEqual(['Alpha (a)', 'b', 'c']);
    });

    it('does not report reordered questions as changed questions, only a note on the page', () => {
        const result = compareDefinitions(survey(page('p1', [q('a'), q('b'), q('c')])), survey(page('p1', [q('c'), q('a'), q('b')])));
        expect(result.pages[0]!.questions).toEqual([]);
        expect(result.pages[0]!.notes).toEqual(['The order of the questions changed.']);
        expect(result.pages[0]!.status).toBe('unchanged');
        expect(result.counts.questionsChanged).toBe(0);
    });

    it('does not shift other questions when one is inserted at the top', () => {
        const result = compareDefinitions(survey(page('p1', [q('a'), q('b')])), survey(page('p1', [q('new'), q('a'), q('b')])));
        expect(result.pages[0]!.questions.map((e) => [e.name, e.status])).toEqual([['new', 'added']]);
        expect(result.pages[0]!.notes).toEqual([]);
    });

    it('detects a question that moved to another page by its name', () => {
        const mover = q('q', { title: 'Mover' });
        const result = compareDefinitions(survey(page('p1', [mover]), page('p2', [])), survey(page('p1', []), page('p2', [mover])));
        expect(result.pages).toHaveLength(1);
        expect(result.pages[0]!.questions[0]).toMatchObject({ status: 'changed', moved: 'Moved from page 1 “p1” to page 2 “p2”' });
        expect(result.counts).toMatchObject({ questionsAdded: 0, questionsRemoved: 0, questionsMoved: 1, questionsChanged: 0 });
    });

    it('names pages by title in moves', () => {
        const older = survey(page('p1', [q('q')], { title: 'Intro' }), page('p2', []));
        const newer = survey(page('p1', [], { title: 'Intro' }), page('p2', [q('q')]));
        expect(compareDefinitions(older, newer).pages[0]!.questions[0]!.moved).toBe('Moved from page 1 “Intro” to page 2 “p2”');
    });

    it('lists an added page and a removed page without listing their questions one by one', () => {
        const older = survey(page('p1', [q('a')]), page('gone', [q('x'), q('y')]));
        const newer = survey(page('p1', [q('a')]), page('fresh', [q('z')], { title: 'Fresh' }));
        const result = compareDefinitions(older, newer);
        expect(result.pages.map((p) => [p.status, p.title, p.questionCount, p.questions.length])).toEqual([
            ['removed', 'gone', 2, 0],
            ['added', 'Fresh', 1, 0],
        ]);
    });

    it('reports changes inside nested panels by the question name and tells which panel it sits in', () => {
        const panel = (title: string, elements: unknown[]): Record<string, unknown> => ({ type: 'panel', name: 'panel1', title, elements });
        const older = survey(page('p1', [panel('Contact', [q('mail', { title: 'E-mail' })])]));
        const newer = survey(page('p1', [panel('Contact', [q('mail', { title: 'Your e-mail' }), q('phone')])]));
        const entries = compareDefinitions(older, newer).pages[0]!.questions;
        expect(entries.map((e) => [e.name, e.status, e.container])).toEqual([
            ['mail', 'changed', 'in panel “Contact”'],
            ['phone', 'added', 'in panel “Contact”'],
        ]);
    });

    it('reports a question moved into a panel', () => {
        const older = survey(page('p1', [q('q'), { type: 'panel', name: 'box', elements: [] }]));
        const newer = survey(page('p1', [{ type: 'panel', name: 'box', elements: [q('q')] }]));
        const entries = compareDefinitions(older, newer).pages[0]!.questions;
        expect(entries).toEqual([expect.objectContaining({ name: 'q', moved: 'Moved into panel “box”' })]);
    });

    it('reports survey settings and page property changes', () => {
        const older = { title: 'Old', pages: [page('p1', [], { title: 'A' })] };
        const newer = { title: 'New', showProgressBar: 'top', pages: [page('p1', [], { title: 'B' })] };
        const result = compareDefinitions(older, newer);
        expect(result.survey.map((c) => [c.property, c.newValue.text])).toEqual([['title', 'New'], ['showProgressBar', 'top']]);
        expect(result.pages[0]).toMatchObject({ status: 'changed', title: 'B' });
        expect(result.pages[0]!.changes[0]).toMatchObject({ property: 'title', label: 'Title' });
    });

    it('handles missing definitions', () => {
        expect(compareDefinitions(null, survey(page('p1', [])))).toMatchObject({ pages: [expect.objectContaining({ status: 'added' })] });
        expect(compareDefinitions(undefined, undefined).hasChanges).toBe(false);
    });
});

describe('page badges', () => {
    it('gives a page a status only when the page itself changed, not when it only holds changed questions', () => {
        const older = survey(page('p1', [q('a', { title: 'A' })]), page('p2', [q('b', { title: 'B' })], { title: 'Two' }));
        const newer = survey(page('p1', [q('a', { title: 'A2' })]), page('p2', [q('b', { title: 'B' })], { title: 'Two renamed' }));
        const result = compareDefinitions(older, newer);
        expect(result.pages.map((p) => [p.name, p.status, p.questions.length])).toEqual([
            ['p1', 'unchanged', 1],
            ['p2', 'changed', 0],
        ]);
    });

    it('does not make a page "changed" for an added or removed question', () => {
        const result = compareDefinitions(survey(page('p1', [q('a')])), survey(page('p1', [q('a'), q('b')])));
        expect(result.pages[0]!.status).toBe('unchanged');
    });
});

describe('question type names', () => {
    const older = survey(page('p1', [{ type: 'rating', name: 'mood' }]));
    const newer = survey(page('p1', [{ type: 'rating', name: 'mood' }, { type: 'comment', name: 'why', title: 'Why?' }]));

    it('uses the injected labeler for the type', () => {
        const result = compareDefinitions(older, newer, { typeLabel: (type) => ({ comment: 'Long Text' })[type] ?? type });
        expect(result.pages[0]!.questions[0]).toMatchObject({ type: 'comment', typeLabel: 'Long Text' });
    });

    it('falls back to the raw type without a labeler', () => {
        expect(compareDefinitions(older, newer).pages[0]!.questions[0]).toMatchObject({ type: 'comment', typeLabel: 'comment' });
    });
});

describe('translations are listed once per language, not under each question', () => {
    const older = survey(
        page('p1', [q('nick', { title: 'Your nickname' }), q('mood', { title: 'Mood', description: 'How?' })], { title: 'About you' }),
    );
    const newer = survey(
        page('p1', [
            q('nick', { title: { default: 'Your nickname', de: 'Ihr Spitzname', fr: 'Votre surnom' } }),
            q('mood', { title: { default: 'Mood', de: 'Stimmung' }, description: { default: 'How?', de: 'Wie?' } }),
        ], { title: { default: 'About you', de: 'Über Sie' } }),
    );

    it('has one entry per language with counts and the texts', () => {
        const result = compareDefinitions(older, newer);
        expect(result.translations.map((t) => [t.languageName, t.added, t.changed, t.removed, t.texts.length])).toEqual([
            ['German', 4, 0, 0, 4],
            ['French', 1, 0, 0, 1],
        ]);
        const german = result.translations[0]!;
        expect(german.texts.map((t) => [t.where, t.what, t.kind, t.newValue.text])).toEqual([
            ['Page “About you”', 'Title', 'added', 'Über Sie'],
            ['Question “Your nickname”', 'Title', 'added', 'Ihr Spitzname'],
            ['Question “Mood”', 'Title', 'added', 'Stimmung'],
            ['Question “Mood”', 'Description', 'added', 'Wie?'],
        ]);
    });

    it('leaves no translation rows in the page and question blocks, so a translation-only change is no question change', () => {
        const result = compareDefinitions(older, newer);
        expect(result.pages).toEqual([]);
        expect(result.counts).toMatchObject({ questionsChanged: 0, questionsAdded: 0, translatedTexts: 5 });
        expect(result.hasChanges).toBe(true);
    });

    it('gives each text its place key and the question type, so the view can group texts by place', () => {
        const german = compareDefinitions(older, newer, { typeLabel: (type) => (type === 'text' ? 'Single-Line Input' : type) }).translations[0]!;
        expect(german.texts.map((t) => [t.placeKey, t.typeLabel])).toEqual([
            ['page:name:p1', null],
            ['question:name:nick', 'Single-Line Input'],
            ['question:name:mood', 'Single-Line Input'],
            ['question:name:mood', 'Single-Line Input'],
        ]);
    });

    it('puts a real edit of an existing translation in the translation section, grouped by language', () => {
        const before = survey(page('p1', [q('n', { title: { default: 'Name', de: 'Nam' } })]));
        const after = survey(page('p1', [q('n', { title: { default: 'Name', de: 'Name (de)' } })]));
        const result = compareDefinitions(before, after);
        expect(result.pages).toEqual([]);
        expect(result.translations).toEqual([
            expect.objectContaining({ language: 'de', added: 0, changed: 1, removed: 0 }),
        ]);
        expect(result.translations[0]!.texts[0]).toMatchObject({ kind: 'changed', oldValue: { text: 'Nam' }, newValue: { text: 'Name (de)' } });
    });

    it('counts a removed language and lists survey-level texts under the place “Survey”', () => {
        const result = compareDefinitions({ title: { default: 'A', de: 'B' }, pages: [] }, { title: 'A', pages: [] });
        expect(result.survey).toEqual([]);
        expect(result.translations).toEqual([expect.objectContaining({ language: 'de', removed: 1 })]);
        expect(result.translations[0]!.texts[0]).toMatchObject({ where: 'Survey', placeKey: 'survey', typeLabel: null, what: 'Title', kind: 'removed' });
        expect(result.total).toBe(1);
    });

    it('keeps a changed default-language text as an ordinary change in the question block', () => {
        const before = survey(page('p1', [q('n', { title: { default: 'A', de: 'X' } })]));
        const after = survey(page('p1', [q('n', { title: { default: 'B', de: 'X' } })]));
        const result = compareDefinitions(before, after);
        expect(result.translations).toEqual([]);
        expect(result.pages[0]!.questions[0]!.changes).toEqual([expect.objectContaining({ label: 'Title', language: 'default' })]);
    });
});

describe('plain-language summary', () => {
    const say = (older: Record<string, unknown>, newer: Record<string, unknown>, subject = 'Version 2'): string[] =>
        summarizeSentences(compareDefinitions(older, newer, { typeLabel: (type) => ({ rating: 'Rating Scale' })[type] ?? type }), subject).sentences;

    it('says what one added question is, its type and its page', () => {
        const older = survey(page('upload', [q('a')], { title: 'Upload' }));
        const newer = survey(page('upload', [q('a'), { type: 'rating', name: 'mood', title: 'Your mood' }], { title: 'Upload' }));
        expect(say(older, newer)).toEqual(['Version 2 added 1 question: “Your mood” (rating scale) on page “Upload”.']);
    });

    it('says several added questions on one page, and a removed question', () => {
        const older = survey(page('p1', [q('gone', { title: 'Old one' })], { title: 'First' }));
        const newer = survey(page('p1', [q('a', { title: 'A' }), q('b', { title: 'B' })], { title: 'First' }));
        expect(say(older, newer)).toEqual([
            'Version 2 added 2 questions on page “First”: “A” (text) and “B” (text).',
            'Version 2 removed 1 question: “Old one” (text) from page “First”.',
        ]);
    });

    it('says what changed for a question, and that it was made required', () => {
        const older = survey(page('p1', [q('nick', { title: 'Nick', isRequired: false })]));
        const newer = survey(page('p1', [q('nick', { title: 'Your nickname', isRequired: true })]));
        expect(say(older, newer, 'Version 3')).toEqual(['Version 3 changed the title of “Your nickname” and made it required.']);
    });

    it('says a question was only made required', () => {
        const older = survey(page('p1', [q('nick', { title: 'Nick' })]));
        const newer = survey(page('p1', [q('nick', { title: 'Nick', isRequired: true })]));
        expect(say(older, newer)).toEqual(['Version 2 made “Nick” required.']);
    });

    it('says translations added for several languages in one sentence', () => {
        const older = survey(page('p1', [q('a', { title: 'A' }), q('b', { title: 'B' })]));
        const newer = survey(page('p1', [
            q('a', { title: { default: 'A', de: 'A-de', fr: 'A-fr', it: 'A-it' } }),
            q('b', { title: { default: 'B', de: 'B-de', fr: 'B-fr', it: 'B-it' } }),
        ]));
        expect(say(older, newer, 'Version 4')).toEqual(['Version 4 added German, French and Italian translations (2 texts each).']);
    });

    it('says moved questions, pages added and removed, survey settings', () => {
        const older = { title: 'Old', pages: [page('p1', [q('m', { title: 'Mover' })], { title: 'One' }), page('gone', [], { title: 'Gone' })] };
        const newer = { title: 'New', pages: [page('p1', [], { title: 'One' }), page('p2', [q('m', { title: 'Mover' })], { title: 'Two' })] };
        expect(say(older, newer)).toEqual([
            'Version 2 added page “Two”.',
            'Version 2 removed page “Gone”.',
            'Version 2 moved “Mover” from page 1 “One” to page 2 “Two”.',
            'Version 2 changed the title of the survey.',
        ]);
    });

    it('caps the sentences and counts the rest', () => {
        const older = survey(...[1, 2, 3, 4, 5, 6, 7].map((n) => page(`p${n}`, [], { title: `P${n}` })));
        const newer = survey(...[1, 2, 3, 4, 5, 6, 7].map((n) => page(`p${n}`, [q(`q${n}`, { title: `Q${n}` })], { title: `P${n}` })));
        const result = summarizeSentences(compareDefinitions(older, newer), 'Version 2');
        expect(result.sentences).toHaveLength(5);
        expect(result.more).toBe(2);
    });
});

describe('localized values', () => {
    it('recognises SurveyJS localized strings only', () => {
        expect(isLocalizedValue({ default: 'Hi', de: 'Hallo' })).toBe(true);
        expect(isLocalizedValue({ de: 'Hallo' })).toBe(true);
        expect(isLocalizedValue({ x: 'a' })).toBe(false);
        expect(isLocalizedValue({ default: 1 })).toBe(false);
        expect(isLocalizedValue('Hi')).toBe(false);
    });

    it('reports translations added to a plain string as texts of the new language only', () => {
        const older = survey(page('p1', [q('q', { title: 'Name' })]));
        const newer = survey(page('p1', [q('q', { title: { default: 'Name', de: 'Name' } })]));
        const result = compareDefinitions(older, newer);
        expect(result.pages).toEqual([]);
        expect(result.translations).toEqual([expect.objectContaining({ language: 'de', languageName: 'German', added: 1 })]);
    });

    it('does not flatten localized choice texts into the default language', () => {
        expect(formatValue([{ value: 'a', text: { default: 'Yes', de: 'Ja' } }]).items).toEqual(['Yes (German: Ja) (a)']);
    });
});

describe('choices per item and language', () => {
    const choices = (...items: unknown[]): Record<string, unknown> => ({ type: 'radiogroup', name: 'q', choices: items });

    it('lists a language added to one choice, matched by value, in the translations', () => {
        const older = survey(page('p1', [choices({ value: 'red', text: 'Red' }, { value: 'blue', text: 'Blue' })]));
        const newer = survey(page('p1', [choices({ value: 'red', text: { default: 'Red', de: 'rot' } }, { value: 'blue', text: 'Blue' })]));
        const result = compareDefinitions(older, newer);
        expect(result.pages).toEqual([]);
        expect(result.translations[0]!.texts).toEqual([
            expect.objectContaining({ where: 'Question “q”', what: 'Choices › “red”', kind: 'added', newValue: expect.objectContaining({ text: 'rot' }) }),
        ]);
    });

    it('lists an edit of an existing choice translation as a changed text', () => {
        const older = survey(page('p1', [choices({ value: 'a', text: { default: 'Yes', de: 'Ja' } })]));
        const newer = survey(page('p1', [choices({ value: 'a', text: { default: 'Yes', de: 'Doch' } })]));
        const [german] = compareDefinitions(older, newer).translations;
        expect(german!.texts[0]).toMatchObject({ what: 'Choices › “a”', kind: 'changed', oldValue: { text: 'Ja' }, newValue: { text: 'Doch' } });
    });

    it('matches choices by value when one is inserted', () => {
        const [question] = compareDefinitions(survey(page('p1', [choices('a', 'b')])), survey(page('p1', [choices('a', 'new', 'b')]))).pages[0]!.questions;
        expect(question!.changes).toHaveLength(1);
        expect(question!.changes[0]!.newValue.items).toEqual(['a', 'new', 'b']);
    });

    it('reports a changed default text of one choice on its own row', () => {
        const older = survey(page('p1', [choices({ value: 'a', text: 'Alpha' })]));
        const newer = survey(page('p1', [choices({ value: 'a', text: 'Alpha 2' })]));
        const [question] = compareDefinitions(older, newer).pages[0]!.questions;
        expect(question!.changes.map((c) => [c.label, c.oldValue.text, c.newValue.text])).toEqual([['Choices › “a”', 'Alpha', 'Alpha 2']]);
    });

    it('reports another change of a choice, such as its visibility condition, on its own row', () => {
        const older = survey(page('p1', [choices({ value: 'a', text: 'Alpha' })]));
        const newer = survey(page('p1', [choices({ value: 'a', text: 'Alpha', visibleIf: '{x} = 1' })]));
        const [question] = compareDefinitions(older, newer).pages[0]!.questions;
        expect(question!.changes).toHaveLength(1);
        expect(question!.changes[0]!.label).toBe('Choices › “a”');
    });

    it('treats plain-string choices that gain translations as the same choices, only translated', () => {
        const older = survey(page('p1', [choices('red', 'blue')]));
        const newer = survey(page('p1', [choices({ value: 'red', text: { default: 'red', de: 'rot' } }, { value: 'blue', text: { default: 'blue', de: 'blau' } })]));
        const result = compareDefinitions(older, newer);
        expect(result.pages).toEqual([]);
        expect(result.translations).toEqual([expect.objectContaining({ language: 'de', added: 2 })]);
    });

    it('reports nothing for identical choices', () => {
        const same = survey(page('p1', [choices({ value: 'a', text: { default: 'A', de: 'Ae' } }, 'b')]));
        expect(compareDefinitions(same, structuredClone(same)).hasChanges).toBe(false);
    });
});

describe('localizable properties from SurveyJS metadata', () => {
    it('treats an object as localized text when the metadata says the property is localizable', () => {
        // Language keys the shape check does not accept; the metadata decides.
        const older = { title: { default: 'A', pt_BR: 'x' }, pages: [] };
        const newer = { title: { default: 'A', pt_BR: 'y' }, pages: [] };
        expect(compareDefinitions(older, newer).survey).toEqual([expect.objectContaining({ language: null })]);
        const result = compareDefinitions(older, newer, { isLocalizable: (_type, property) => property === 'title' });
        expect(result.survey).toEqual([]);
        expect(result.translations[0]!.texts[0]).toMatchObject({ kind: 'changed', oldValue: { text: 'x' }, newValue: { text: 'y' } });
    });

    it('does not split a property the metadata says is not localizable, even if it looks localized', () => {
        const result = compareDefinitions({ other: { de: 'a' }, pages: [] }, { other: { de: 'b' }, pages: [] }, { isLocalizable: () => false });
        expect(result.survey).toHaveLength(1);
        expect(result.survey[0]).toMatchObject({ language: null, property: 'other' });
        expect(result.translations).toEqual([]);
    });

    it('falls back to the shape when the metadata does not know the property', () => {
        const result = compareDefinitions({ title: { default: 'A' }, pages: [] }, { title: { default: 'A', de: 'B' }, pages: [] }, { isLocalizable: () => undefined });
        expect(result.translations).toEqual([expect.objectContaining({ language: 'de', added: 1 })]);
    });

    it('compares a plain string of a localizable property as the default language', () => {
        const result = compareDefinitions({ title: 'A', pages: [] }, { title: 'B', pages: [] }, { isLocalizable: () => true });
        expect(result.survey).toEqual([expect.objectContaining({ label: 'Title', language: 'default' })]);
    });
});

describe('direction of a comparison', () => {
    it('puts the older revision first whichever was picked first, so added translations read as additions', () => {
        const v3 = { revision: 3, definition: survey(page('p1', [q('q', { title: 'Name' })])) };
        const v4 = { revision: 4, definition: survey(page('p1', [q('q', { title: { default: 'Name', de: 'Name (de)' } })])) };
        for (const [first, second] of [[v4, v3], [v3, v4]] as const) {
            const [older, newer] = olderFirst(first, second);
            expect([older.revision, newer.revision]).toEqual([3, 4]);
            expect(compareDefinitions(older.definition, newer.definition).translations[0]).toMatchObject({ language: 'de', added: 1 });
        }
    });
});

describe('formatValue', () => {
    it('formats empty values, booleans, numbers and objects', () => {
        expect(formatValue(undefined)).toEqual({ text: '(empty)', empty: true });
        expect(formatValue([])).toEqual({ text: '(empty)', empty: true });
        expect(formatValue(true).text).toBe('Yes');
        expect(formatValue(false).text).toBe('No');
        expect(formatValue(3).text).toBe('3');
        expect(formatValue({ a: 1 }).text).toBe('{"a":1}');
    });
});
