/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The WebView runtime is built by Vite for the browser (`npm run build:webview`).
 * `react-native` is Flow source that Vite cannot parse, so no module the runtime
 * loads at run time may import it: one value import of a shell module (as
 * `api/surveys.ts` is) breaks the build. Vitest aliases `react-native` to a
 * stub, so only this walk of the source catches it before CI's build does.
 * Type-only imports are erased and do not count.
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ENTRY = fileURLToPath(new URL('../../src/webview/runtime/main.tsx', import.meta.url));
const VALUE_IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]/gm;

function resolveLocal(from: string, spec: string): string | null {
    const base = resolve(dirname(from), spec);
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
        if (existsSync(candidate) && /\.tsx?$/.test(candidate)) return candidate;
    }
    return null;
}

/** Every local module the runtime loads, with the bare packages each imports by value. */
function walk(entry: string): Map<string, string[]> {
    const seen = new Map<string, string[]>();
    const queue = [entry];
    while (queue.length > 0) {
        const file = queue.pop() as string;
        if (seen.has(file)) continue;
        const packages: string[] = [];
        seen.set(file, packages);
        for (const match of readFileSync(file, 'utf8').matchAll(VALUE_IMPORT)) {
            const spec = match[1] as string;
            if (spec.startsWith('.')) {
                const local = resolveLocal(file, spec);
                if (local !== null) queue.push(local);
            } else {
                packages.push(spec);
            }
        }
    }
    return seen;
}

describe('the WebView runtime bundle', () => {
    it('loads no module that imports react-native', () => {
        const modules = walk(ENTRY);
        expect(modules.size).toBeGreaterThan(3);
        const offenders = [...modules].filter(([, packages]) => packages.some((p) => p === 'react-native' || p.startsWith('react-native/')));
        expect(offenders.map(([file]) => file)).toEqual([]);
    });
});
