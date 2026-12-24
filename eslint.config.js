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
const noNode = {
  regex: '^node:',
  message: 'The core must run without Node built-ins.',
};
const noPackages = {
  regex: '^(?!node:)[^./]',
  message: 'The core has no dependencies.',
};
const noReactLayer = {
  regex: '^\\.{1,2}/(.*/)?react(/|$)',
  message: 'The core must not import from the React layer.',
};
const noApplication = {
  regex: '^\\.{1,2}/(.*/)?application(/|$)',
  message: 'The domain must not import from the application layer.',
};
const applicationPortsOnly = {
  regex: '^\\.{1,2}/(.*/)?application(?!/ports(\\.[jt]sx?)?$)(/|$)',
  message: 'Parsers may import only application/ports from the application layer.',
};
const noParsers = {
  regex: '^\\.{1,2}/(.*/)?parsers(/|$)',
  message: 'Parsers are outbound adapters; inner layers must not import them.',
};
const noCoreEntry = {
  regex: '^(\\./)?\\.\\.(/index(\\.[jt]sx?)?|/)?$|(^|/)core(/index(\\.[jt]sx?)?)?/?$',
  message: 'A layer must not import the core entry, which reaches every layer.',
};
const noAdapters = {
  regex: '(^|/)adapters(/|$)',
  message: 'Components and hooks reach adapters only through the composed services.',
};
const coreEntryOnly = {
  regex: '(^|/)core/(?!index(\\.[jt]sx?)?$)',
  message: 'Import the core only through core/index.',
};
const coreEntryOrTestSupport = {
  regex: '(^|/)core/(?!(index(\\.[jt]sx?)?|application/testFakes|parsers/testSupport)$)',
  message: 'Tests import the core only through core/index or its test support modules.',
};

/** Test code of the core, which runs in Node and under Vitest. */
const coreTestFiles = [
  'src/core/**/*.test.ts',
  'src/core/**/testFakes.ts',
  'src/core/**/testSupport.ts',
  'src/core/**/parserContract.ts',
];

/** A zone of the core: its layer rules everywhere, and no packages at all outside test code. */
const coreZone = (files, ...patterns) => [
  { files, rules: restrictImports(noReact, noReactLayer, ...patterns) },
  {
    files,
    ignores: coreTestFiles,
    rules: restrictImports(noReact, noReactLayer, noNode, noPackages, ...patterns),
  },
];

export default defineConfig(
  globalIgnores(['dist/', 'coverage/', '.tools/', '.superpowers/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: { globals: globals.node },
  },
  // In this order: a later zone replaces the rule of an earlier one.
  ...coreZone(['src/core/**']),
  ...coreZone(['src/core/domain/**'], noApplication, noParsers, noCoreEntry),
  ...coreZone(['src/core/application/**'], noParsers, noCoreEntry),
  ...coreZone(['src/core/parsers/**'], applicationPortsOnly, noCoreEntry),
  {
    files: ['src/core/**'],
    ignores: coreTestFiles,
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: 'ImportExpression', message: 'The core imports statically only.' },
      ],
      'no-restricted-properties': [
        'error',
        ...['fetch', 'window', 'document', 'navigator'].map((property) => ({
          object: 'globalThis',
          property,
          message: 'The core must run without browser globals.',
        })),
      ],
    },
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
    files: ['src/react/components/**', 'src/react/hooks/**'],
    rules: restrictImports(coreEntryOnly, noAdapters),
  },
  {
    files: ['src/react/**/*.test.{ts,tsx}'],
    rules: restrictImports(coreEntryOrTestSupport),
  },
);
