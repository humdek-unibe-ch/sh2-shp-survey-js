/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
// Layer rules only (rule 7.22). Keep this config to boundaries plus what
// the TypeScript parser needs, so existing code is not flooded with
// unrelated lint errors.
// Flat config: a later no-restricted-imports replaces an earlier one for
// the same file, so the outside-api block repeats the SDK patterns and
// adds axios.
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

const layerMessageSdk =
  'Rule 7.22: host code comes only from @selfhelp/shared/plugin-sdk.';
const layerMessageFetch =
  'Rule 7.22: web requests belong in src/api/ only. Move this call into the plugin API layer.';

const tsParser = {
  parser: tseslint.parser,
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
  },
};

const sdkPatterns = [
  {
    regex: '^@selfhelp/(?!shared/plugin-sdk(?:/|$)).+',
    message: layerMessageSdk,
  },
  {
    regex: '^@selfhelp/shared$',
    message: layerMessageSdk,
  },
];

export default tseslint.config(
  // Global ignores must be alone in their object (ESLint flat-config rule).
  {
    ignores: ['dist/**', 'test-results/**', 'node_modules/**', 'coverage/**'],
  },
  {
    linterOptions: {
      reportUnusedDisableDirectives: 'off',
    },
  },
  // Soften recommended noise that is not a layer rule.
  {
    ...eslint.configs.recommended,
    rules: {
      ...eslint.configs.recommended.rules,
      'no-unused-vars': 'off',
      'no-undef': 'off',
    },
  },
  // Host package imports: only @selfhelp/shared/plugin-sdk (all src, incl. api).
  {
    name: 'surveyjs-plugin/layers-sdk',
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/__tests__/**', '**/*.test.{ts,tsx}', '**/tests/**'],
    languageOptions: tsParser,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: sdkPatterns,
        },
      ],
    },
  },
  // Network + SDK again outside src/api/** (tests excluded).
  // F578: licence health check fetch in src/index.ts.
  {
    name: 'surveyjs-plugin/layers-network',
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/api/**',
      '**/__tests__/**',
      '**/*.test.{ts,tsx}',
      '**/tests/**',
      'src/index.ts',
    ],
    languageOptions: tsParser,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'axios',
              message: layerMessageFetch,
            },
          ],
          patterns: sdkPatterns,
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.name='fetch']",
          message: layerMessageFetch,
        },
        {
          selector:
            "CallExpression[callee.object.name='window'][callee.property.name='fetch']",
          message: layerMessageFetch,
        },
        {
          selector:
            "CallExpression[callee.object.name='globalThis'][callee.property.name='fetch']",
          message: layerMessageFetch,
        },
      ],
    },
  },
);
