/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Reference-plugin release-contract test (plan MEDIUM 9 / CRITICAL 5).
 *
 * Asserts the SurveyJS `plugin.json` is internally consistent and that its
 * SelfHelp compatibility range resolves against the CURRENT core version scheme
 * (pre-release 0.1.x), not the legacy 8.x/1.x schemes. This is the
 * official-plugin guardrail: if a core/version-scheme change ever breaks
 * resolution, this test fails before a broken manifest is published to the
 * unified registry.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(
    readFileSync(path.resolve(here, '..', '..', 'plugin.json'), 'utf8'),
) as {
    id: string;
    version: string;
    pluginApiVersion: string;
    compatibility: {
        selfhelp: string;
        reactNative?: string;
        expoSdk?: string;
        mobile?: string;
    };
    backend: { composer: { version: string } };
    mobile: { version: string };
    security: { trustLevel: string; signing: { required: boolean } };
    dataAccess: { ownedTables: string[]; ownedDataTablePrefix: string };
    permissions: Array<{ key: string }>;
    adminPages: Array<{ slug: string; permission: string }>;
    apiRoutes: Array<{ name: string; path: string; methods: string[]; public?: boolean; permission?: string; permissions?: string[] }>;
};

/** The first core with the texts and the error contract this version uses (plugin API 0.6.0). */
const CURRENT_CORE = '0.3.0';

interface Semver { major: number; minor: number; patch: number; pre?: string }

function parse(v: string): Semver {
    const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(v);
    if (!m) throw new Error(`not semver: ${v}`);
    return { major: +m[1]!, minor: +m[2]!, patch: +m[3]!, pre: m[4] };
}

function cmp(a: Semver, b: Semver): number {
    if (a.major !== b.major) return a.major - b.major;
    if (a.minor !== b.minor) return a.minor - b.minor;
    if (a.patch !== b.patch) return a.patch - b.patch;
    if (a.pre && b.pre) return a.pre.localeCompare(b.pre);
    if (a.pre) return -1; // a prerelease < its release
    if (b.pre) return 1;
    return 0;
}

/** Minimal `>=a <b` (space-joined) range satisfier — enough for plugin ranges. */
function satisfies(version: string, range: string): boolean {
    const v = parse(version);
    return range
        .trim()
        .split(/\s+/)
        .every((part) => {
            if (part.startsWith('>=')) return cmp(v, parse(part.slice(2))) >= 0;
            if (part.startsWith('<=')) return cmp(v, parse(part.slice(2))) <= 0;
            if (part.startsWith('>')) return cmp(v, parse(part.slice(1))) > 0;
            if (part.startsWith('<')) return cmp(v, parse(part.slice(1))) < 0;
            if (part.startsWith('=')) return cmp(v, parse(part.slice(1))) === 0;
            return cmp(v, parse(part)) === 0;
        });
}

describe('SurveyJS plugin.json release contract', () => {
    it('is the official, signed-policy reference plugin', () => {
        expect(manifest.id).toBe('sh2-shp-survey-js');
        expect(manifest.security.trustLevel).toBe('official');
        expect(typeof manifest.security.signing.required).toBe('boolean');
    });

    it('keeps version consistent across backend composer + mobile package', () => {
        expect(manifest.backend.composer.version).toBe(manifest.version);
        expect(manifest.mobile.version).toBe(manifest.version);
    });

    it('resolves against the current 0.x core version scheme (not legacy 8.x/1.x)', () => {
        expect(satisfies(CURRENT_CORE, manifest.compatibility.selfhelp)).toBe(true);
        // A later core patch still resolves; a core without the text store does not.
        expect(satisfies('0.3.99', manifest.compatibility.selfhelp)).toBe(true);
        expect(satisfies('0.2.0', manifest.compatibility.selfhelp)).toBe(false);
        expect(satisfies('0.1.52', manifest.compatibility.selfhelp)).toBe(false);
    });

    it('declares an OPEN-ENDED core range (ecosystem compatibility policy)', () => {
        // Policy (backend docs/developer/26-plugin-compatibility-rules.md): the core
        // axis is an open-ended minimum; breaking plugin-facing changes are
        // signalled via pluginApiVersion, and retroactive breakage via the registry
        // blocked flag / advisories. A closed upper bound would wrongly block every
        // future core minor. The floor is the first core with the plugin API 0.6.0
        // texts and the error contract this version uses.
        expect(manifest.compatibility.selfhelp.trim()).toBe('>=0.3.0');
        expect(satisfies('0.3.0', manifest.compatibility.selfhelp)).toBe(true);
        expect(satisfies('1.0.0', manifest.compatibility.selfhelp)).toBe(true);
        // Below the declared floor still fails.
        expect(satisfies('0.2.0', manifest.compatibility.selfhelp)).toBe(false);
    });

    it('declares the dual-axis mobile compatibility for the Manager gate', () => {
        // The SelfHelp Manager gates this plugin's mobile package on BOTH the
        // platform axes (reactNative / expoSdk) AND the host mobile-renderer
        // contract (`compatibility.mobile`, mirrors @selfhelp/shared
        // MOBILE_RENDERER_VERSION; 0.4.0 has upload, permissions and device storage).
        // `build-plugin-release.mjs` maps this field into the published release
        // descriptor the gate reads.
        expect(manifest.compatibility.reactNative).toBeTruthy();
        expect(manifest.compatibility.expoSdk).toBeTruthy();
        expect(manifest.compatibility.mobile).toBe('>=0.4.0');
    });

    it('marks every route either public or permitted, and the participant routes public (rule 4.9)', () => {
        for (const route of manifest.apiRoutes) {
            expect(route.permission, `${route.name} must not use retired key "permission"`).toBeUndefined();
            const permissions = route.permissions ?? [];
            // The host refuses a route that does neither, and one that does both.
            expect(route.public === true || permissions.length > 0, route.name).toBe(true);
            expect(route.public === true && permissions.length > 0, route.name).toBe(false);
        }
        const participant = manifest.apiRoutes.filter((route) => route.path.startsWith('/plugins/sh2-shp-survey-js/'));
        expect(participant.length).toBeGreaterThan(0);
        for (const route of participant) {
            expect(route.public, route.name).toBe(true);
        }
    });

    it('declares owned tables under its reserved data-table prefix', () => {
        expect(manifest.dataAccess.ownedTables.length).toBeGreaterThan(0);
        expect(manifest.dataAccess.ownedDataTablePrefix).toMatch(/^sh2_surveyjs_/);
    });

    it('opens the admin screens with surveyjs.survey.read and keeps changes behind the other permissions', () => {
        const read = 'surveyjs.survey.read';
        expect(manifest.permissions.map((p) => p.key)).toContain(read);
        expect(manifest.adminPages.every((p) => p.permission === read)).toBe(true);
        for (const route of manifest.apiRoutes.filter((r) => r.name.startsWith('surveyjs_admin_'))) {
            const allowed = route.permissions ?? (route.permission ? [route.permission] : []);
            if (route.methods.includes('GET')) {
                expect(allowed, route.name).toContain(read);
            } else {
                expect(allowed, route.name).not.toContain(read);
            }
        }
    });
});
