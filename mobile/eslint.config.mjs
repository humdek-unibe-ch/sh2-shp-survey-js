/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
// Layer rules only (rule 7.22 / 7.13). Keep this config to boundaries plus
// what the TypeScript parser needs. Generated WebView HTML is ignored.
// SDK and axios share one no-restricted-imports so flat config does not
// override one with the other.
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

const layerMessageSdk =
  'Rule 7.22: host code comes only from @selfhelp/shared/plugin-sdk.';
const layerMessageNetwork =
  'Rule 7.13 / 7.22: mobile requests go only through the host services bridge. Do not call fetch or axios here.';

const tsParser = {
  parser: tseslint.parser,
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
  },
};

// Product files keep eslint-disable for react-hooks (host app lint). We do not
// install that plugin here; a no-op stub keeps those directives valid.
const reactHooksStub = {
  rules: {
    'exhaustive-deps': {
      meta: { schema: [] },
      create() {
        return {};
      },
    },
  },
};

export default tseslint.config(
  // Global ignores must be alone in their object (ESLint flat-config rule).
  {
    ignores: [
      'dist/**',
      'src/webview/generated/**',
      'node_modules/**',
      'coverage/**',
    ],
  },
  {
    linterOptions: {
      reportUnusedDisableDirectives: 'off',
    },
  },
  {
    ...eslint.configs.recommended,
    rules: {
      ...eslint.configs.recommended.rules,
      'no-unused-vars': 'off',
      'no-undef': 'off',
    },
  },
  {
    name: 'surveyjs-plugin-mobile/react-hooks-stub',
    files: ['src/**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooksStub,
    },
    rules: {
      'react-hooks/exhaustive-deps': 'off',
    },
  },
  // Host package imports: only @selfhelp/shared/plugin-sdk; no axios.
  // F578: stripHtmlToText from @selfhelp/shared (not plugin-sdk) in lifecycle.ts.
  {
    name: 'surveyjs-plugin-mobile/layers-sdk',
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      '**/__tests__/**',
      '**/*.test.{ts,tsx}',
      'src/runtime/lifecycle.ts',
    ],
    languageOptions: tsParser,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'axios',
              message: layerMessageNetwork,
            },
          ],
          patterns: [
            {
              regex: '^@selfhelp/(?!shared/plugin-sdk(?:/|$)).+',
              message: layerMessageSdk,
            },
            {
              regex: '^@selfhelp/shared$',
              message: layerMessageSdk,
            },
          ],
        },
      ],
    },
  },
  // No fetch anywhere in src (host bridge owns network).
  {
    name: 'surveyjs-plugin-mobile/layers-network',
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/__tests__/**', '**/*.test.{ts,tsx}'],
    languageOptions: tsParser,
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.name='fetch']",
          message: layerMessageNetwork,
        },
        {
          selector:
            "CallExpression[callee.object.name='window'][callee.property.name='fetch']",
          message: layerMessageNetwork,
        },
        {
          selector:
            "CallExpression[callee.object.name='globalThis'][callee.property.name='fetch']",
          message: layerMessageNetwork,
        },
      ],
    },
  },
);
