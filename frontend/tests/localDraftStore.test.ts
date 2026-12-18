/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalDraftStore } from '../src/runtime/localDraftStore';

describe('LocalDraftStore', () => {
    let store: LocalDraftStore;

    beforeEach(() => {
        window.localStorage.clear();
        store = new LocalDraftStore('tpfwb-test');
    });

    afterEach(() => {
        window.localStorage.clear();
    });

    it('saves and reloads the most recent draft', () => {
        store.save({ responseId: 'r1', data: { a: 1 }, pageNo: 0 });
        const loaded = store.loadLatest();
        expect(loaded?.responseId).toBe('r1');
        expect(loaded?.data).toEqual({ a: 1 });
    });

    it('keeps drafts keyed by responseId for direct lookup', () => {
        store.save({ responseId: 'r1', data: { a: 1 }, pageNo: 0 });
        store.save({ responseId: 'r2', data: { b: 2 }, pageNo: 1 });
        expect(store.load('r1')?.data).toEqual({ a: 1 });
        expect(store.load('r2')?.data).toEqual({ b: 2 });
    });

    it('gives a draft back only to the person who wrote it', () => {
        new LocalDraftStore('tpfwb-test', 'user:3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b07').save({ responseId: 'r1', data: { name: 'teste' }, pageNo: 0 });

        expect(new LocalDraftStore('tpfwb-test', 'guest').loadLatest(), 'the next person after logout').toBeNull();
        expect(new LocalDraftStore('tpfwb-test', 'user:4a2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b01').load('r1'), 'another user').toBeNull();
        expect(new LocalDraftStore('tpfwb-test', 'user:3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b07').loadLatest()?.data).toEqual({ name: 'teste' });
    });

    it('clear removes only the targeted draft', () => {
        store.save({ responseId: 'r1', data: { a: 1 }, pageNo: 0 });
        store.save({ responseId: 'r2', data: { b: 2 }, pageNo: 1 });
        store.clear('r1');
        expect(store.load('r1')).toBeNull();
        expect(store.load('r2')?.data).toEqual({ b: 2 });
    });
});
