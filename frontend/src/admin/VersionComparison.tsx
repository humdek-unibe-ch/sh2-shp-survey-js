/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The body of the Versions tab's comparison dialog, for a researcher:
 * a few plain sentences first, then the translations once per language,
 * the survey settings, and the changed pages and questions. A line diff of
 * the two JSON definitions is folded away under "Technical details (JSON)".
 * The diff itself is `compareDefinitions` in `versionChanges.ts`.
 */

import { useMemo, useState } from 'react';
import { Accordion, Alert, Badge, Box, Card, Divider, Group, List, ScrollArea, SimpleGrid, Stack, Text, UnstyledButton, VisuallyHidden } from '@mantine/core';

import { diffLines, foldUnchanged, jsonLines } from './jsonDiff';

import type { IDisplayValue, ILanguageChanges, IPageChange, IPropertyChange, IQuestionChange, ITranslationText, IVersionChanges } from './versionChanges';

export interface IVersionComparisonProps {
    changes: IVersionChanges;
    /** Plain sentences from `summarizeSentences`, and how many more changes they leave out. */
    summary: { sentences: string[]; more: number };
    olderDefinition: unknown;
    newerDefinition: unknown;
}

// One colour per kind of change; the word is always shown too.
const KIND_BADGE = {
    added: { color: 'green', label: 'Added' },
    removed: { color: 'red', label: 'Removed' },
    changed: { color: 'blue', label: 'Changed' },
    moved: { color: 'gray', label: 'Moved' },
} as const;

function KindBadge({ kind }: { kind: keyof typeof KIND_BADGE }): React.ReactElement {
    return <Badge color={KIND_BADGE[kind].color} variant="light">{KIND_BADGE[kind].label}</Badge>;
}

export function VersionComparison({ changes, summary, olderDefinition, newerDefinition }: IVersionComparisonProps): React.ReactElement {
    return (
        // A modal does not scroll (rule 12.1): only this list does, up to what the screen leaves after the header, versions and buttons.
        <ScrollArea.Autosize mah="calc(100dvh - 25rem)">
            <Stack gap="md" pr="sm">
                {!changes.hasChanges ? (
                    <Alert color="gray" title="These two versions are the same." />
                ) : (
                    <>
                        <Card withBorder p="sm">
                            <Stack gap={4}>
                                <Text fw={600}>What changed</Text>
                                <List size="sm" spacing={2}>
                                    {summary.sentences.map((sentence) => <List.Item key={sentence}>{sentence}</List.Item>)}
                                </List>
                                {summary.more > 0 && <Text size="sm" c="dimmed">{`and ${summary.more} more ${summary.more === 1 ? 'change' : 'changes'}, listed below.`}</Text>}
                            </Stack>
                        </Card>
                        {changes.translations.length > 0 && <TranslationsCard languages={changes.translations} />}
                        {(changes.survey.length > 0 || changes.notes.length > 0) && (
                            <Card withBorder p="sm">
                                <Stack gap="xs">
                                    <Text fw={600}>Survey settings</Text>
                                    {changes.notes.map((note) => <Text key={note} size="sm">{note}</Text>)}
                                    <PropertyChanges changes={changes.survey} />
                                </Stack>
                            </Card>
                        )}
                        {changes.pages.map((page) => (
                            <PageCard key={`${page.status}-${page.name}-${page.position}`} page={page} />
                        ))}
                    </>
                )}
                <details>
                    <summary style={{ cursor: 'pointer' }}>Technical details (JSON)</summary>
                    <JsonDiff older={olderDefinition} newer={newerDefinition} />
                </details>
            </Stack>
        </ScrollArea.Autosize>
    );
}

const plural = (n: number, word: string): string => `${n} ${n === 1 ? word : `${word}s`}`;

/** The header of one language: a badge per kind of change, the language, and the counts. */
function LanguageHeader({ language }: { language: ILanguageChanges }): React.ReactElement {
    const kinds = (['added', 'changed', 'removed'] as const).filter((kind) => language[kind] > 0);
    return (
        <Group gap="xs" wrap="wrap">
            {kinds.map((kind) => <KindBadge key={kind} kind={kind} />)}
            <Text fw={500} size="sm">{language.languageName}</Text>
            {kinds.length === 1 ? (
                <Badge color="gray" variant="light" tt="none">{plural(language[kinds[0]!], 'text')}</Badge>
            ) : kinds.map((kind) => (
                <Badge key={kind} color="gray" variant="light" tt="none">{`${language[kind]} ${kind}`}</Badge>
            ))}
        </Group>
    );
}

interface ITranslationPlace {
    where: string;
    typeLabel: string | null;
    texts: ITranslationText[];
}

/** The texts of one language, by the survey, page or question they belong to, in their order. */
function byPlace(texts: ITranslationText[]): ITranslationPlace[] {
    const places = new Map<string, ITranslationPlace>();
    for (const text of texts) {
        const place = places.get(text.placeKey);
        if (place) place.texts.push(text);
        else places.set(text.placeKey, { where: text.where, typeLabel: text.typeLabel, texts: [text] });
    }
    return [...places.values()];
}

// Label on the left, the text on the right. When every text of a language changed the same way, the
// header badge says it and the rows stay plain; in a mixed language every row gets a thin bar in the
// colour of its badge. Shared objects, as a language can have many rows.
const TEXT_ROW_BASE: React.CSSProperties = {
    gridTemplateColumns: 'minmax(6rem, 1fr) 2fr', gap: 'var(--mantine-spacing-xs)', alignItems: 'baseline', paddingLeft: 'var(--mantine-spacing-xs)',
};
const TEXT_ROW_PLAIN: React.CSSProperties = { ...TEXT_ROW_BASE, borderLeft: '3px solid transparent' };
const TEXT_ROW_MARKED: Record<ITranslationText['kind'], React.CSSProperties> = {
    added: { ...TEXT_ROW_BASE, borderLeft: '3px solid var(--mantine-color-green-filled)' },
    changed: { ...TEXT_ROW_BASE, borderLeft: '3px solid var(--mantine-color-blue-filled)' },
    removed: { ...TEXT_ROW_BASE, borderLeft: '3px solid var(--mantine-color-red-filled)' },
};

/** Whether a language mixes added, changed and removed texts, so each row needs its own marker. */
const isMixed = (language: { added: number; changed: number; removed: number }): boolean =>
    [language.added, language.changed, language.removed].filter((count) => count > 0).length > 1;

function TranslationsCard({ languages }: { languages: ILanguageChanges[] }): React.ReactElement {
    return (
        <Card withBorder p="sm">
            <Stack gap="xs">
                <Text fw={600}>Translations</Text>
                <Accordion multiple variant="contained" chevronPosition="left">
                    {languages.map((language) => (
                        <Accordion.Item key={language.language} value={language.language}>
                            <Accordion.Control><LanguageHeader language={language} /></Accordion.Control>
                            <Accordion.Panel>
                                <Stack gap="sm">
                                    {byPlace(language.texts).map((place, placeIndex) => (
                                        <Stack key={`${place.where}-${placeIndex}`} gap="xs">
                                            {placeIndex > 0 && <Divider />}
                                            <Group gap="xs">
                                                <Text size="sm" fw={600}>{place.where}</Text>
                                                {place.typeLabel && <Text size="xs" c="dimmed">{place.typeLabel}</Text>}
                                            </Group>
                                            {place.texts.map((text, index) => (
                                                <Box key={`${text.what}-${index}`} display="grid" style={isMixed(language) ? TEXT_ROW_MARKED[text.kind] : TEXT_ROW_PLAIN}>
                                                    <Text size="xs" c="dimmed">{text.what}</Text>
                                                    <TranslatedText text={text} mixed={isMixed(language)} />
                                                </Box>
                                            ))}
                                        </Stack>
                                    ))}
                                </Stack>
                            </Accordion.Panel>
                        </Accordion.Item>
                    ))}
                </Accordion>
            </Stack>
        </Card>
    );
}

const WRAP: React.CSSProperties = { overflowWrap: 'anywhere' };

/** An added text as it is; a removed one dimmed and struck through; a changed one as old → new. */
function TranslatedText({ text, mixed }: { text: ITranslationText; mixed: boolean }): React.ReactElement {
    if (text.kind === 'added') {
        return (
            <Text size="sm" style={WRAP}>
                {mixed && <VisuallyHidden>Added: </VisuallyHidden>}
                {text.newValue.text}
            </Text>
        );
    }
    const old = (caption: string): React.ReactElement => (
        <Text size="sm" c="dimmed" td="line-through" style={WRAP}>
            <VisuallyHidden>{`${caption}: `}</VisuallyHidden>
            {text.oldValue.text}
        </Text>
    );
    if (text.kind === 'removed') return old('Removed');
    return (
        <Group gap={6} wrap="wrap">
            {old('Before')}
            <Text size="sm" c="dimmed" aria-hidden>→</Text>
            <Text size="sm" style={WRAP}>
                <VisuallyHidden>After: </VisuallyHidden>
                {text.newValue.text}
            </Text>
        </Group>
    );
}

function PageCard({ page }: { page: IPageChange }): React.ReactElement {
    return (
        <Card withBorder p="sm">
            <Stack gap="xs">
                <Group gap="xs">
                    <Text fw={600}>{`Page ${page.position}: “${page.title}”`}</Text>
                    {page.status !== 'unchanged' && <KindBadge kind={page.status} />}
                    {(page.status === 'added' || page.status === 'removed') && (
                        <Text size="sm" c="dimmed">{`${page.questionCount} ${page.questionCount === 1 ? 'question' : 'questions'}`}</Text>
                    )}
                </Group>
                {page.notes.map((note) => <Text key={note} size="sm">{note}</Text>)}
                <PropertyChanges changes={page.changes} />
                {page.questions.map((question, index) => (
                    <QuestionRow key={`${question.name}-${index}`} question={question} />
                ))}
            </Stack>
        </Card>
    );
}

function QuestionRow({ question }: { question: IQuestionChange }): React.ReactElement {
    return (
        <Stack gap={4} pl="sm" style={{ borderLeft: '2px solid var(--mantine-color-default-border)' }}>
            <Group gap="xs">
                {question.status !== 'changed' && <KindBadge kind={question.status} />}
                {question.status === 'changed' && question.changes.length > 0 && <KindBadge kind="changed" />}
                {question.moved && <KindBadge kind="moved" />}
                <Text size="sm" fw={500}>
                    {`Question “${question.title}”`}
                    {question.typeLabel ? ` (${question.typeLabel})` : ''}
                </Text>
                {question.container && <Text size="xs" c="dimmed">{question.container}</Text>}
            </Group>
            {question.moved && <Text size="sm">{question.moved}</Text>}
            <PropertyChanges changes={question.changes} />
        </Stack>
    );
}

function PropertyChanges({ changes }: { changes: IPropertyChange[] }): React.ReactElement | null {
    if (changes.length === 0) return null;
    return (
        <Stack gap="xs">
            {changes.map((change, index) => (
                <div key={`${change.property}-${change.language ?? ''}-${index}`}>
                    <Text size="sm" fw={500}>{change.label}</Text>
                    <SimpleGrid cols={2} spacing="xs">
                        <ValueBox caption="Before" color="red" value={change.oldValue} />
                        <ValueBox caption="After" color="teal" value={change.newValue} />
                    </SimpleGrid>
                </div>
            ))}
        </Stack>
    );
}

function ValueBox({ caption, color, value }: { caption: string; color: string; value: IDisplayValue }): React.ReactElement {
    return (
        <div>
            <Text size="xs" c="dimmed">{caption}</Text>
            {value.items ? (
                <List size="sm" c={color} spacing={0}>
                    {value.items.map((item, index) => <List.Item key={`${item}-${index}`}>{item}</List.Item>)}
                </List>
            ) : (
                <Text size="sm" c={value.empty ? 'dimmed' : color} fs={value.empty ? 'italic' : undefined} style={{ overflowWrap: 'anywhere' }}>
                    {value.text}
                </Text>
            )}
        </div>
    );
}

// Lines of the JSON diff: what went in red with "−", what came in green with "+"; the sign carries the meaning.
const DIFF_LINE_BASE: React.CSSProperties = { display: 'flex', whiteSpace: 'pre', paddingRight: 'var(--mantine-spacing-xs)' };
const DIFF_LINE = {
    same: { sign: ' ', style: DIFF_LINE_BASE },
    removed: { sign: '−', style: { ...DIFF_LINE_BASE, background: 'var(--mantine-color-red-light)', color: 'var(--mantine-color-red-light-color)' } },
    added: { sign: '+', style: { ...DIFF_LINE_BASE, background: 'var(--mantine-color-green-light)', color: 'var(--mantine-color-green-light-color)' } },
} as const;
const DIFF_GUTTER: React.CSSProperties = { flex: '0 0 2ch', textAlign: 'center', userSelect: 'none' };
const DIFF_BOX: React.CSSProperties = {
    overflowX: 'auto',
    fontFamily: 'var(--mantine-font-family-monospace)',
    fontSize: 'var(--mantine-font-size-xs)',
    lineHeight: 1.5,
    border: '1px solid var(--mantine-color-default-border)',
    borderRadius: 'var(--mantine-radius-sm)',
};
const FOLD_ROW: React.CSSProperties = { display: 'block', width: '100%', padding: '2px var(--mantine-spacing-xs)', background: 'var(--mantine-color-gray-light)' };

/** The two definitions as one line diff; long unchanged stretches stay folded until opened. */
function JsonDiff({ older, newer }: { older: unknown; newer: unknown }): React.ReactElement {
    const blocks = useMemo(() => foldUnchanged(diffLines(jsonLines(older), jsonLines(newer))), [older, newer]);
    const [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set());
    return (
        <Stack gap={4} mt="xs">
            <Text size="xs" c="dimmed">− only in the older version, + only in the newer version</Text>
            <Box role="region" aria-label="Changed lines of the JSON definition, older to newer" tabIndex={0} style={DIFF_BOX}>
                <div style={{ width: 'max-content', minWidth: '100%' }}>
                    {blocks.map((block, blockIndex) => (block.kind === 'folded' && !opened.has(blockIndex) ? (
                        <UnstyledButton
                            key={blockIndex}
                            fz="xs"
                            c="dimmed"
                            ff="monospace"
                            style={FOLD_ROW}
                            onClick={() => setOpened((current) => new Set(current).add(blockIndex))}
                        >
                            {`… ${plural(block.lines.length, 'unchanged line')} (show)`}
                        </UnstyledButton>
                    ) : block.lines.map((line, lineIndex) => (
                        <div key={`${blockIndex}-${lineIndex}`} style={DIFF_LINE[line.kind].style}>
                            <span style={DIFF_GUTTER}>{DIFF_LINE[line.kind].sign}</span>
                            <span>{line.text}</span>
                        </div>
                    ))))}
                </div>
            </Box>
        </Stack>
    );
}
