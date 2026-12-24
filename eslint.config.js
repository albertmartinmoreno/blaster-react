import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Architecture zones. A later config block replaces the rule options of an
// earlier one, so every zone lists everything it forbids.
const restrictImports = (...patterns) => ({
  'no-restricted-imports': ['error', { patterns }],
});

const noReact = {
  regex: '^react(-dom)?(/|$)',
  message: 'The core must not depend on React.',
};
const noReactLayer = {
  regex: '^\\.{1,2}/(.*/)?react(/|$)',
  message: 'The core must not import from the React layer.',
};
const noApplication = {
  regex: '^\\.{1,2}/(.*/)?application(/|$)',
  message: 'The domain must not import from the application layer.',
};
const noParsers = {
  regex: '^\\.{1,2}/(.*/)?parsers(/|$)',
  message: 'Parsers are outbound adapters; inner layers must not import them.',
};
const coreEntryOnly = {
  regex: '(^|/)core/(?!index(\\.[jt]sx?)?$)',
  message: 'Import the core only through core/index.',
};
const coreEntryOrTestSupport = {
  regex: '(^|/)core/(?!(index(\\.[jt]sx?)?|application/testFakes|parsers/testSupport)$)',
  message: 'Tests import the core only through core/index or its test support modules.',
};

export default defineConfig(
  globalIgnores(['dist/', 'coverage/', '.tools/', '.superpowers/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['src/core/**'],
    rules: restrictImports(noReact, noReactLayer),
  },
  {
    files: ['src/core/domain/**'],
    rules: restrictImports(noReact, noReactLayer, noApplication, noParsers),
  },
  {
    files: ['src/core/application/**'],
    rules: restrictImports(noReact, noReactLayer, noParsers),
  },
  {
    // Node types re-declare some of these, so the compiler alone cannot reject them.
    files: ['src/core/**'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...['window', 'document', 'DOMParser', 'Blob', 'File', 'fetch', 'navigator'].map((name) => ({
          name,
          message: 'The core must run without browser globals.',
        })),
      ],
    },
  },
  {
    files: ['src/react/**'],
    rules: restrictImports(coreEntryOnly),
  },
  {
    files: ['src/react/**/*.test.{ts,tsx}'],
    rules: restrictImports(coreEntryOrTestSupport),
  },
);
