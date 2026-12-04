/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Editor-readable comparison of two survey definitions, for the
 * Versions tab. Pure: no SurveyJS import, so it is unit-testable; the
 * caller passes the helpers that need SurveyJS (the Creator's property
 * names, question type names, and which properties are localizable).
 *
 * Pages and questions are matched by `name`, never by array index, so
 * inserting or reordering does not make everything look changed.
 * Questions are matched across the whole survey, which is how a question
 * that moved to another page (or into a panel) is recognised.
 *
 * `computeDefinitionDiff` in `definitionDiff.ts` stays the cheap change
 * counter of the Designer header; this module describes the changes.
 */

export type TPropertyLabeler = (elementType: string, property: string) => string;

/** True or false from SurveyJS metadata; undefined when the property is not known. */
export type TLocalizableCheck = (elementType: string, property: string) => boolean | undefined;

export interface ICompareHelpers {
    labelFor?: TPropertyLabeler;
    isLocalizable?: TLocalizableCheck;
    /** The Creator's friendly name of a question type ("rating" becomes "Rating Scale"). */
    typeLabel?: (type: string) => string;
}

/** A value ready to show: `items` is set for lists, `empty` for a missing value. */
export interface IDisplayValue {
    text: string;
    items?: string[];
    empty?: boolean;
}

export interface IPropertyChange {
    property: string;
    /** Readable label; a localized value carries the language, e.g. "Question title (German)". */
    label: string;
    /** The label without the language, e.g. "Question title" or "Choices › “red”". */
    baseLabel: string;
    /** Language code of a localized value (`default` is not suffixed), else null. */
    language: string | null;
    oldValue: IDisplayValue;
    newValue: IDisplayValue;
}

/** One translated text that was added, changed or removed, e.g. where "Question “Your nickname”", what "Title", text "Ihr Spitzname". */
export interface ITranslationText {
    /** What the text belongs to: "Survey", "Page “Intro”" or "Question “Your nickname”". */
    where: string;
    /** Tells apart two places with the same heading, e.g. two questions with the same title. */
    placeKey: string;
    /** The question's friendly type name; null for the survey and pages. */
    typeLabel: string | null;
    /** Which of its texts: "Title", "Description", "Choices › “red”". */
    what: string;
    kind: 'added' | 'changed' | 'removed';
    oldValue: IDisplayValue;
    newValue: IDisplayValue;
}

/** Everything that changed in one language, across the whole survey. */
export interface ILanguageChanges {
    language: string;
    languageName: string;
    added: number;
    changed: number;
    removed: number;
    texts: ITranslationText[];
}

export interface IQuestionChange {
    name: string;
    title: string;
    type: string | null;
    /** The Creator's friendly name of the type, e.g. "Rating Scale"; the raw type without a labeler. */
    typeLabel: string | null;
    /** Title of the page it is on (the older page for a removed question). */
    page: string;
    status: 'added' | 'removed' | 'changed';
    /** Set when the question changed page or panel, e.g. "Moved from page 1 to page 2". */
    moved: string | null;
    /** Set when the question sits inside a panel, e.g. "in panel “Contact”". */
    container: string | null;
    /** Changes other than translations; those are in `IVersionChanges.translations`. */
    changes: IPropertyChange[];
}

export interface IPageChange {
    name: string;
    title: string;
    /** 1-based position: in the newer version, or in the older one for a removed page. */
    position: number;
    /** `unchanged`: the page itself is as before and only groups changed questions. */
    status: 'added' | 'removed' | 'changed' | 'unchanged';
    /** Questions on an added or removed page; they are not listed one by one. */
    questionCount: number;
    changes: IPropertyChange[];
    notes: string[];
    questions: IQuestionChange[];
}

export interface IVersionChanges {
    survey: IPropertyChange[];
    translations: ILanguageChanges[];
    notes: string[];
    pages: IPageChange[];
    counts: {
        pagesAdded: number;
        pagesRemoved: number;
        questionsAdded: number;
        questionsRemoved: number;
        questionsChanged: number;
        questionsMoved: number;
        settings: number;
        translatedTexts: number;
    };
    total: number;
    hasChanges: boolean;
}

type TJson = Record<string, unknown>;
type TTextMap = Record<string, string>;
type TResolvedHelpers = ICompareHelpers & { labelFor: TPropertyLabeler };

interface IFlatElement {
    key: string;
    json: TJson;
    pageKey: string;
    /** Names of the enclosing panels, outermost first. */
    panels: string[];
    /** Keys of the enclosing panels, outermost first. */
    panelKeys: string[];
    index: number;
}

interface IFlatPage {
    key: string;
    json: TJson;
    index: number;
}

// Properties that hold nested elements; they are compared through the elements themselves.
const CHILD_KEYS = ['elements', 'templateElements'];

const LOCALE_KEY = /^(default|[a-z]{2,3}(-[A-Za-z0-9]+)*)$/;

function isPlainObject(value: unknown): value is TJson {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A SurveyJS localized string: `{ "default": "Hi", "de": "Hallo" }`. */
export function isLocalizedValue(value: unknown): value is Record<string, string> {
    if (!isPlainObject(value)) return false;
    const keys = Object.keys(value);
    return keys.length > 0 && keys.every((key) => LOCALE_KEY.test(key) && typeof value[key] === 'string');
}

function stableStringify(value: unknown): string {
    if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'undefined';
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
    const record = value as TJson;
    return `{${Object.keys(record).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(record[k])}`).join(',')}}`;
}

function sameValue(a: unknown, b: unknown): boolean {
    return stableStringify(a) === stableStringify(b);
}

function languageName(code: string): string {
    try {
        return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;
    } catch {
        return code;
    }
}

/** "isRequired" -> "Is required"; the fallback when no labeler knows the property. */
export function humanizePropertyName(property: string): string {
    const words = property
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' ')
        .trim()
        .toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
}

function localizedText(value: Record<string, string>): string {
    const entries = Object.entries(value).filter(([, text]) => text !== '');
    const base = value.default;
    const others = entries.filter(([code]) => code !== 'default').map(([code, text]) => `${languageName(code)}: ${text}`);
    if (!base) return others.join('; ');
    return others.length > 0 ? `${base} (${others.join('; ')})` : base;
}

function formatItem(item: unknown): string {
    if (typeof item === 'string') return item;
    if (typeof item === 'boolean') return item ? 'Yes' : 'No';
    if (typeof item === 'number') return String(item);
    if (isLocalizedValue(item)) return localizedText(item);
    if (isPlainObject(item)) {
        const label = [item.text, item.title, item.name].find((candidate) => (typeof candidate === 'string' && candidate !== '') || isLocalizedValue(candidate));
        if (label !== undefined) {
            const text = formatItem(label);
            return item.value !== undefined && String(item.value) !== text ? `${text} (${formatItem(item.value)})` : text;
        }
        return JSON.stringify(item);
    }
    return JSON.stringify(item) ?? '';
}

export function formatValue(value: unknown): IDisplayValue {
    if (value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)) {
        return { text: '(empty)', empty: true };
    }
    if (Array.isArray(value)) {
        const items = value.map(formatItem);
        return { text: items.join(', '), items };
    }
    return { text: formatItem(value) };
}

/** Indexes among the pages (or elements) that exist in both versions, so an insertion shifts nobody. */
function commonOrderChanged(olderKeys: string[], newerKeys: string[]): boolean {
    const newerSet = new Set(newerKeys);
    const olderSet = new Set(olderKeys);
    const a = olderKeys.filter((key) => newerSet.has(key));
    const b = newerKeys.filter((key) => olderSet.has(key));
    return a.some((key, i) => key !== b[i]);
}

/** A string is the default language; a missing value is no text; anything else is not text. */
function asTextMap(value: unknown): TTextMap | null {
    if (value === undefined || value === null || value === '') return {};
    if (typeof value === 'string') return { default: value };
    if (isPlainObject(value) && Object.values(value).every((text) => typeof text === 'string')) return value as TTextMap;
    return null;
}

function usesLocalization(type: string, property: string, before: unknown, after: unknown, isLocalizable?: TLocalizableCheck): boolean {
    if (asTextMap(before) === null || asTextMap(after) === null) return false;
    // SurveyJS metadata wins; the shape of the value decides when the property is not known.
    return isLocalizable?.(type, property) ?? (isLocalizedValue(before) || isLocalizedValue(after));
}

/** One change per language that differs; the default language is not suffixed. */
function localizedRows(property: string, baseLabel: string, before: TTextMap, after: TTextMap): IPropertyChange[] {
    const codes = [...new Set([...Object.keys(before), ...Object.keys(after)])];
    codes.sort((a, b) => (a === 'default' ? -1 : b === 'default' ? 1 : a.localeCompare(b)));
    return codes
        .filter((code) => (before[code] ?? '') !== (after[code] ?? ''))
        .map((code) => ({
            property,
            baseLabel,
            label: code === 'default' ? baseLabel : `${baseLabel} (${languageName(code)})`,
            language: code,
            oldValue: formatValue(before[code]),
            newValue: formatValue(after[code]),
        }));
}

/** Choices, matrix rows and the like: a list of strings or of `{ value, text }` objects. */
function isItemList(value: unknown): value is unknown[] {
    return Array.isArray(value) && value.length > 0
        && value.every((item) => typeof item === 'string' || typeof item === 'number' || (isPlainObject(item) && 'value' in item));
}

function itemKey(item: unknown): string {
    return String(isPlainObject(item) ? item.value : item);
}

/**
 * Items are matched by `value`. Added, removed or reordered items give one
 * row with both lists; an item whose texts changed gives a row per language,
 * and any other change of an item (for example its visibility condition)
 * gives a row with the item before and after.
 */
function itemListChanges(property: string, label: string, before: unknown[], after: unknown[]): IPropertyChange[] {
    const rows: IPropertyChange[] = [];
    const beforeByKey = new Map(before.map((item) => [itemKey(item), item]));
    const afterByKey = new Map(after.map((item) => [itemKey(item), item]));
    const listChanged = [...beforeByKey.keys()].some((key) => !afterByKey.has(key))
        || [...afterByKey.keys()].some((key) => !beforeByKey.has(key))
        || commonOrderChanged([...beforeByKey.keys()], [...afterByKey.keys()]);
    if (listChanged) {
        rows.push({ property, label, baseLabel: label, language: null, oldValue: formatValue(before), newValue: formatValue(after) });
    }
    // An item without a text shows its value, and "a" is the same item as { value: "a" }.
    const textOf = (item: unknown): TTextMap => ({ default: itemKey(item), ...(isPlainObject(item) ? asTextMap(item.text) ?? {} : {}) });
    const rest = (item: unknown): unknown => {
        if (!isPlainObject(item)) return { value: item };
        const { text: _text, ...others } = item;
        return others;
    };
    for (const [key, previous] of beforeByKey) {
        const current = afterByKey.get(key);
        if (current === undefined) continue;
        const itemLabel = `${label} › “${key}”`;
        rows.push(...localizedRows(property, itemLabel, textOf(previous), textOf(current)));
        if (!sameValue(rest(previous), rest(current))) {
            rows.push({ property, label: itemLabel, baseLabel: itemLabel, language: null, oldValue: formatValue(previous), newValue: formatValue(current) });
        }
    }
    return rows;
}

function propertyChanges(elementType: string, older: TJson, newer: TJson, helpers: TResolvedHelpers, skip: string[]): IPropertyChange[] {
    const changes: IPropertyChange[] = [];
    const keys = [...new Set([...Object.keys(older), ...Object.keys(newer)])].filter((key) => !skip.includes(key));
    for (const property of keys) {
        const before = older[property];
        const after = newer[property];
        if (sameValue(before, after)) continue;
        const label = helpers.labelFor(elementType, property);
        if ((isItemList(before) || isItemList(after)) && [before, after].every((v) => v === undefined || Array.isArray(v))) {
            changes.push(...itemListChanges(property, label, (before as unknown[] | undefined) ?? [], (after as unknown[] | undefined) ?? []));
        } else if (usesLocalization(elementType, property, before, after, helpers.isLocalizable)) {
            changes.push(...localizedRows(property, label, asTextMap(before) ?? {}, asTextMap(after) ?? {}));
        } else {
            changes.push({ property, label, baseLabel: label, language: null, oldValue: formatValue(before), newValue: formatValue(after) });
        }
    }
    return changes;
}

/**
 * Changes of a single language are not edits of the element but of its
 * translation; they are returned apart, so the caller can list them once
 * per language instead of under every question.
 */
function describeChanges(
    elementType: string,
    older: TJson,
    newer: TJson,
    helpers: TResolvedHelpers,
    skip: string[],
): { changes: IPropertyChange[]; translated: IPropertyChange[] } {
    const all = propertyChanges(elementType, older, newer, helpers, skip);
    const inline = (change: IPropertyChange): boolean => change.language === null || change.language === 'default';
    return { changes: all.filter(inline), translated: all.filter((change) => !inline(change)) };
}

function textOf(value: unknown): string | null {
    if (typeof value === 'string' && value !== '') return value;
    if (isLocalizedValue(value)) return value.default || Object.values(value).find((text) => text !== '') || null;
    return null;
}

function elementLabel(json: TJson, fallback: string): string {
    return textOf(json.title) ?? textOf(json.name) ?? fallback;
}

function flattenPages(definition: TJson | null | undefined): { pages: IFlatPage[]; elements: Map<string, IFlatElement> } {
    const rawPages = Array.isArray(definition?.pages) ? (definition.pages as unknown[]).filter(isPlainObject) : [];
    const pages: IFlatPage[] = rawPages.map((json, index) => ({
        key: typeof json.name === 'string' && json.name !== '' ? `name:${json.name}` : `idx:${index}`,
        json,
        index,
    }));
    const elements = new Map<string, IFlatElement>();
    const walk = (list: unknown, pageKey: string, panels: string[], panelKeys: string[], prefix: string): void => {
        if (!Array.isArray(list)) return;
        list.filter(isPlainObject).forEach((json, index) => {
            const key = typeof json.name === 'string' && json.name !== '' ? `name:${json.name}` : `${prefix}/idx:${index}`;
            elements.set(key, { key, json, pageKey, panels, panelKeys, index });
            const inner = [...panels, elementLabel(json, `Panel ${index + 1}`)];
            const innerKeys = [...panelKeys, key];
            for (const childKey of CHILD_KEYS) walk(json[childKey], pageKey, inner, innerKeys, key);
        });
    };
    for (const page of pages) walk(page.json.elements, page.key, [], [], page.key);
    return { pages, elements };
}

/** The two versions as [older, newer], whichever was picked first: Before is always the older revision. */
export function olderFirst<T extends { revision: number }>(a: T, b: T): [T, T] {
    return a.revision <= b.revision ? [a, b] : [b, a];
}

/** `older` and `newer` are the earlier and the later version; the caller orders them. */
export function compareDefinitions(
    older: TJson | null | undefined,
    newer: TJson | null | undefined,
    options: ICompareHelpers = {},
): IVersionChanges {
    const helpers: TResolvedHelpers = { ...options, labelFor: options.labelFor ?? ((_type, property) => humanizePropertyName(property)) };
    const before = flattenPages(older);
    const after = flattenPages(newer);
    const beforePages = new Map(before.pages.map((page) => [page.key, page]));
    const afterPages = new Map(after.pages.map((page) => [page.key, page]));

    const pageName = (page: IFlatPage): string => {
        const title = textOf(page.json.title) ?? textOf(page.json.name);
        return title ? `page ${page.index + 1} “${title}”` : `page ${page.index + 1}`;
    };
    const pageTitle = (page: IFlatPage): string => textOf(page.json.title) ?? textOf(page.json.name) ?? `Page ${page.index + 1}`;
    const typeLabelOf = (type: string | null): string | null => (type === null ? null : helpers.typeLabel?.(type) ?? type);

    // Translated texts, collected per language over the survey, its pages and its questions.
    const languages = new Map<string, ILanguageChanges>();
    const collect = (place: { where: string; placeKey: string; typeLabel: string | null }, rows: IPropertyChange[]): void => {
        for (const row of rows) {
            const code = row.language as string;
            let entry = languages.get(code);
            if (!entry) {
                entry = { language: code, languageName: languageName(code), added: 0, changed: 0, removed: 0, texts: [] };
                languages.set(code, entry);
            }
            const kind = row.oldValue.empty ? 'added' : row.newValue.empty ? 'removed' : 'changed';
            entry[kind] += 1;
            const what = row.property === 'title' ? 'Title' : row.baseLabel;
            entry.texts.push({ ...place, what, kind, oldValue: row.oldValue, newValue: row.newValue });
        }
    };

    const surveyResult = describeChanges('survey', (older ?? {}) as TJson, (newer ?? {}) as TJson, helpers, ['pages']);
    const survey = surveyResult.changes;
    collect({ where: 'Survey', placeKey: 'survey', typeLabel: null }, surveyResult.translated);

    const notes: string[] = [];
    if (commonOrderChanged(before.pages.map((p) => p.key), after.pages.map((p) => p.key))) {
        notes.push('The order of the pages changed.');
    }

    const countIn = (pageKey: string, elements: Map<string, IFlatElement>): number =>
        [...elements.values()].filter((element) => element.pageKey === pageKey && element.json.type !== 'panel').length;

    const pageChanges = new Map<string, IPageChange>();
    const pageFor = (page: IFlatPage, status: IPageChange['status'], elementsOfPage: Map<string, IFlatElement>): IPageChange => {
        const existing = pageChanges.get(page.key);
        if (existing) return existing;
        const created: IPageChange = {
            name: typeof page.json.name === 'string' ? page.json.name : '',
            title: pageTitle(page),
            position: page.index + 1,
            status,
            questionCount: status === 'added' || status === 'removed' ? countIn(page.key, elementsOfPage) : 0,
            changes: [],
            notes: [],
            questions: [],
        };
        pageChanges.set(page.key, created);
        return created;
    };

    for (const page of before.pages) {
        if (!afterPages.has(page.key)) pageFor(page, 'removed', before.elements);
    }
    for (const page of after.pages) {
        const previous = beforePages.get(page.key);
        if (!previous) {
            pageFor(page, 'added', after.elements);
            continue;
        }
        const { changes, translated } = describeChanges('page', previous.json, page.json, helpers, ['name', ...CHILD_KEYS]);
        collect({ where: `Page “${pageTitle(page)}”`, placeKey: `page:${page.key}`, typeLabel: null }, translated);
        const beforeOrder = [...before.elements.values()].filter((e) => e.pageKey === page.key && e.panels.length === 0).map((e) => e.key);
        const afterOrder = [...after.elements.values()].filter((e) => e.pageKey === page.key && e.panels.length === 0).map((e) => e.key);
        const orderChanged = commonOrderChanged(beforeOrder, afterOrder);
        if (changes.length > 0 || orderChanged) {
            const entry = pageFor(page, changes.length > 0 ? 'changed' : 'unchanged', after.elements);
            entry.changes = changes;
            if (orderChanged) entry.notes.push('The order of the questions changed.');
        }
    }

    const addedKeys = new Set<string>();
    const removedKeys = new Set<string>();
    for (const [key] of after.elements) if (!before.elements.has(key)) addedKeys.add(key);
    for (const [key] of before.elements) if (!after.elements.has(key)) removedKeys.add(key);

    const questionTitle = (json: TJson, index: number): string => elementLabel(json, `Question ${index + 1}`);
    const containerOf = (panels: string[]): string | null => (panels.length > 0 ? `in panel “${panels[panels.length - 1]}”` : null);
    const place = (page: IFlatPage | undefined, entry: IQuestionChange): void => {
        if (page) pageFor(page, beforePages.has(page.key) ? 'unchanged' : 'added', after.elements).questions.push(entry);
    };

    for (const [key, element] of after.elements) {
        const page = afterPages.get(element.pageKey);
        const type = typeof element.json.type === 'string' ? element.json.type : null;
        const name = typeof element.json.name === 'string' ? element.json.name : '';
        const previous = before.elements.get(key);
        const title = questionTitle(element.json, element.index);
        if (!previous) {
            // On a new page, or inside a new panel, the page or panel entry already says it.
            if (!beforePages.has(element.pageKey) || element.panelKeys.some((panelKey) => addedKeys.has(panelKey))) continue;
            place(page, {
                name, title, type, typeLabel: typeLabelOf(type), page: page ? pageTitle(page) : '', status: 'added', moved: null,
                container: containerOf(element.panels), changes: [],
            });
            continue;
        }
        const { changes, translated } = describeChanges(type ?? 'question', previous.json, element.json, helpers, ['name', ...CHILD_KEYS]);
        collect({ where: `Question “${title}”`, placeKey: `question:${key}`, typeLabel: typeLabelOf(type) }, translated);
        let moved: string | null = null;
        const oldPage = beforePages.get(previous.pageKey);
        if (previous.pageKey !== element.pageKey && oldPage && page) {
            moved = `Moved from ${pageName(oldPage)} to ${pageName(page)}`;
        } else if (previous.panelKeys.join('/') !== element.panelKeys.join('/')) {
            moved = element.panels.length > 0 ? `Moved into panel “${element.panels[element.panels.length - 1]}”` : 'Moved out of its panel';
        }
        if (changes.length === 0 && !moved) continue;
        place(page, {
            name, title, type, typeLabel: typeLabelOf(type), page: page ? pageTitle(page) : '', status: 'changed', moved,
            container: containerOf(element.panels), changes,
        });
    }

    for (const [key, element] of before.elements) {
        if (after.elements.has(key)) continue;
        const page = beforePages.get(element.pageKey);
        if (!page) continue;
        if (!afterPages.has(page.key) || element.panelKeys.some((panelKey) => removedKeys.has(panelKey))) continue;
        const type = typeof element.json.type === 'string' ? element.json.type : null;
        const entry: IQuestionChange = {
            name: typeof element.json.name === 'string' ? element.json.name : '',
            title: questionTitle(element.json, element.index),
            type,
            typeLabel: typeLabelOf(type),
            page: pageTitle(page),
            status: 'removed',
            moved: null,
            container: containerOf(element.panels),
            changes: [],
        };
        // A removed question is listed on the page it was on, which still exists.
        const afterPage = afterPages.get(page.key);
        if (afterPage) pageFor(afterPage, 'unchanged', after.elements).questions.push(entry);
    }

    // A removed page sorts by its old position, the others by their new one.
    const pages = [...pageChanges.values()].sort((a, b) => a.position - b.position || (a.status === 'removed' ? -1 : 1));

    const translations = [...languages.values()];
    const counts = {
        pagesAdded: pages.filter((p) => p.status === 'added').length,
        pagesRemoved: pages.filter((p) => p.status === 'removed').length,
        questionsAdded: 0,
        questionsRemoved: 0,
        questionsChanged: 0,
        questionsMoved: 0,
        settings: survey.length,
        translatedTexts: translations.reduce((sum, language) => sum + language.texts.length, 0),
    };
    let total = counts.settings + counts.translatedTexts + notes.length + counts.pagesAdded + counts.pagesRemoved;
    for (const page of pages) {
        total += page.notes.length + page.changes.length;
        for (const question of page.questions) {
            total += 1;
            if (question.status === 'added') counts.questionsAdded += 1;
            else if (question.status === 'removed') counts.questionsRemoved += 1;
            else if (question.changes.length > 0) counts.questionsChanged += 1;
            else counts.questionsMoved += 1;
        }
    }

    return { survey, translations, notes, pages, counts, total, hasChanges: total > 0 };
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

function joinList(items: string[]): string {
    if (items.length <= 1) return items.join('');
    return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Up to three quoted names, then "and N more". */
function nameList(names: string[]): string {
    const shown = names.slice(0, 3);
    return names.length > 3 ? `${shown.join(', ')} and ${names.length - 3} more` : joinList(shown);
}

const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** The labels of a list of changes as they read in a sentence ("question title and description"). */
function labelPhrase(changes: IPropertyChange[]): string {
    const labels = [...new Set(changes.map((change) => lowerFirst(change.baseLabel.split(' › ')[0]!)))];
    return labels.length > 3 ? `${labels.length} settings` : joinList(labels);
}

/**
 * Plain sentences for the top of the comparison, generated from the diff:
 * what was added, removed, moved and changed, which translations came or
 * went, and which survey settings changed. `subject` starts every sentence
 * ("Version 4"). At most `cap` sentences are returned; `more` counts the rest.
 */
export function summarizeSentences(changes: IVersionChanges, subject: string, cap = 5): { sentences: string[]; more: number } {
    const all: string[] = [];
    const say = (rest: string): void => { all.push(`${subject} ${rest}`); };
    const pages = (status: IPageChange['status']): string[] => changes.pages.filter((page) => page.status === status).map((page) => `“${page.title}”`);
    const questions = changes.pages.flatMap((page) => page.questions);
    const described = (question: IQuestionChange): string => `“${question.title}”${question.typeLabel ? ` (${question.typeLabel.toLowerCase()})` : ''}`;

    for (const [status, verb] of [['added', 'added'], ['removed', 'removed']] as const) {
        const names = pages(status);
        if (names.length > 0) say(`${verb} ${names.length === 1 ? 'page' : `${names.length} pages:`} ${nameList(names)}.`);
    }

    for (const [status, verb, preposition] of [['added', 'added', 'on'], ['removed', 'removed', 'from']] as const) {
        const byPage = new Map<string, IQuestionChange[]>();
        for (const question of questions.filter((q) => q.status === status)) {
            byPage.set(question.page, [...(byPage.get(question.page) ?? []), question]);
        }
        for (const [page, list] of byPage) {
            const names = nameList(list.map(described));
            say(list.length === 1
                ? `${verb} 1 question: ${names} ${preposition} page “${page}”.`
                : `${verb} ${list.length} questions ${preposition} page “${page}”: ${names}.`);
        }
    }

    const moved = questions.filter((question) => question.moved);
    if (moved.length > 2) {
        say(`moved ${moved.length} questions to other pages or panels: ${nameList(moved.map((q) => `“${q.title}”`))}.`);
    } else {
        for (const question of moved) say(`moved “${question.title}” ${question.moved!.slice('Moved '.length)}.`);
    }

    const edited = questions.filter((question) => question.status === 'changed' && question.changes.length > 0);
    if (edited.length > 2) {
        say(`changed ${edited.length} questions: ${nameList(edited.map((q) => `“${q.title}”`))}.`);
    } else {
        for (const question of edited) {
            const required = question.changes.find((change) => change.property === 'isRequired');
            const others = question.changes.filter((change) => change !== required);
            const madeRequired = required ? `made ${others.length > 0 ? 'it' : `“${question.title}”`} ${required.newValue.text === 'Yes' ? 'required' : 'optional'}` : null;
            if (others.length === 0 && madeRequired) say(`${madeRequired}.`);
            else say(`changed the ${labelPhrase(others)} of “${question.title}”${madeRequired ? ` and ${madeRequired}` : ''}.`);
        }
    }

    for (const kind of ['added', 'removed', 'changed'] as const) {
        const involved = changes.translations.filter((language) => language[kind] > 0);
        if (involved.length === 0) continue;
        const counts = involved.map((language) => language[kind]);
        const total = counts.reduce((sum, n) => sum + n, 0);
        const names = joinList(involved.map((language) => language.languageName));
        if (kind === 'changed') {
            say(`changed ${plural(total, 'translated text')} (${names}).`);
            continue;
        }
        const size = counts.every((n) => n === counts[0]) ? `${plural(counts[0]!, 'text')}${involved.length > 1 ? ' each' : ''}` : `${plural(total, 'text')} in total`;
        say(kind === 'added'
            ? `added ${names} ${involved.length === 1 ? 'translation' : 'translations'} (${size}).`
            : `removed the ${names} ${involved.length === 1 ? 'translation' : 'translations'} (${size}).`);
    }

    if (changes.survey.length > 0) say(`changed the ${labelPhrase(changes.survey)} of the survey.`);
    if (changes.notes.length > 0) say('changed the order of the pages.');
    for (const page of changes.pages) {
        if (page.notes.length > 0) say(`changed the order of the questions on page “${page.title}”.`);
    }

    return { sentences: all.slice(0, cap), more: Math.max(0, all.length - cap) };
}
