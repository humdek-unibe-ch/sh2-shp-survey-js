/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/** The JSON part of the version comparison shows which lines went and came, and folds what stayed. */
import { describe, expect, it } from 'vitest';

import { diffLines, foldUnchanged, jsonLines, type IDiffLine } from '../src/admin/jsonDiff';

const signs = (lines: IDiffLine[]): string[] => lines.map((line) => `${{ same: ' ', added: '+', removed: '-' }[line.kind]}${line.text}`);

describe('diffLines', () => {
    it('marks unchanged, removed and added lines, removed before the lines replacing them', () => {
        expect(signs(diffLines(['a', 'b', 'c', 'd'], ['a', 'x', 'c', 'd', 'e']))).toEqual([' a', '-b', '+x', ' c', ' d', '+e']);
    });

    it('finds the lines both versions share even when the change is in the middle', () => {
        expect(signs(diffLines(['{', '"a": 1,', '"b": 2', '}'], ['{', '"a": 1,', '"new": 3,', '"b": 2', '}']))).toEqual([
            ' {', ' "a": 1,', '+"new": 3,', ' "b": 2', ' }',
        ]);
    });

    it('handles a version with no lines and identical versions', () => {
        expect(signs(diffLines([], ['a']))).toEqual(['+a']);
        expect(signs(diffLines(['a'], []))).toEqual(['-a']);
        expect(signs(diffLines(['a', 'b'], ['a', 'b']))).toEqual([' a', ' b']);
    });

    it('diffs the pretty-printed definitions with two spaces per level, keys in their stored order', () => {
        const lines = diffLines(jsonLines({ title: 'A', pages: [] }), jsonLines({ title: 'B', pages: [] }));
        expect(signs(lines)).toEqual([' {', '-  "title": "A",', '+  "title": "B",', '   "pages": []', ' }']);
    });
});

describe('foldUnchanged', () => {
    const same = (n: number, prefix = 's'): IDiffLine[] => Array.from({ length: n }, (_, i) => ({ kind: 'same', text: `${prefix}${i}` }));

    it('keeps three lines around a change and folds a long unchanged stretch between changes', () => {
        const lines: IDiffLine[] = [{ kind: 'removed', text: 'old' }, ...same(40), { kind: 'added', text: 'new' }];
        const blocks = foldUnchanged(lines);
        expect(blocks.map((block) => [block.kind, block.lines.length])).toEqual([['lines', 4], ['folded', 34], ['lines', 4]]);
        expect(blocks[0]!.lines.map((line) => line.text)).toEqual(['old', 's0', 's1', 's2']);
        expect(blocks[2]!.lines.map((line) => line.text)).toEqual(['s37', 's38', 's39', 'new']);
    });

    it('folds the unchanged start and end completely, keeping only the context next to the change', () => {
        const blocks = foldUnchanged([...same(10, 'a'), { kind: 'added', text: 'new' }, ...same(10, 'b')]);
        expect(blocks.map((block) => [block.kind, block.lines.length])).toEqual([['folded', 7], ['lines', 7], ['folded', 7]]);
    });

    it('does not fold a stretch that would hide fewer than four lines', () => {
        const blocks = foldUnchanged([{ kind: 'added', text: 'x' }, ...same(9), { kind: 'added', text: 'y' }]);
        expect(blocks).toEqual([{ kind: 'lines', lines: expect.any(Array) }]);
        expect(blocks[0]!.lines).toHaveLength(11);
    });

    it('folds identical versions into one stretch', () => {
        expect(foldUnchanged(same(12)).map((block) => [block.kind, block.lines.length])).toEqual([['folded', 12]]);
    });
});
