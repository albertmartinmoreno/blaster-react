/**
 * Checks the package as a consumer gets it: packs it, installs the tarball into scratch projects
 * under the system temporary directory, and uses it from there. Run after `npm run build`.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const scratch = mkdtempSync(join(tmpdir(), 'blaster-check-'));
const tsc = join(root, 'node_modules/typescript/bin/tsc');

/** What `blaster-react/core` documents, and so all that it may export at run time. */
const PUBLIC_CORE_NAMES = [
  'BUCKET_COLORS',
  'BUCKET_LABELS',
  'BlastError',
  'BlastLoadError',
  'BlastParseError',
  'ExportError',
  'UnsupportedFormatError',
  'eValueBucket',
  'formatEValue',
  'formatPercent',
  'formatScore',
  'formatTotalScore',
  'hspQueryRange',
  'loadReport',
  'mergeOverlappingRanges',
  'queryCover',
  'residueColor',
  'residueTextColor',
  'scoreBucket',
  'summarizeHit',
  'textParser',
  'xmlParser',
];

/** What src/core/index.ts marks as `@internal`. */
const INTERNAL_NAMES = [
  'buildTableCsv',
  'exportTableCsv',
  'exportView',
  'initialViewState',
  'matchPercent',
  'normalizeText',
  'selectHit',
  'selectHsp',
  'selectQuery',
  'viewReducer',
  'ViewAction',
  'ViewState',
];

function run(command, args, cwd) {
  try {
    return execFileSync(command, args, { cwd, encoding: 'utf8', stdio: 'pipe' });
  } catch (error) {
    const output = `${error.stdout}${error.stderr}`;
    throw new Error(`${command} ${args.join(' ')} failed:\n${output}`, { cause: error });
  }
}

const installed = (name) =>
  `${name}@${JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'))).version}`;

function project(name) {
  const directory = join(scratch, name);
  mkdirSync(directory);
  writeFileSync(join(directory, 'package.json'), '{ "private": true, "type": "module" }\n');
  return directory;
}

const install = (directory, ...args) =>
  run('npm', ['install', '--no-audit', '--no-fund', '--prefer-offline', ...args], directory);

/** Runs an ES module inside a project, so that it resolves what a consumer would. */
function node(directory, code) {
  writeFileSync(join(directory, 'check.mjs'), code);
  return run(process.execPath, ['check.mjs'], directory);
}

/** Type-checks files of a project, including the declarations of what they import. */
function typecheck(directory, files, compilerOptions) {
  const config = {
    compilerOptions: {
      target: 'es2022',
      strict: true,
      noEmit: true,
      skipLibCheck: false,
      types: [],
      ...compilerOptions,
    },
    files,
  };
  writeFileSync(join(directory, 'tsconfig.json'), JSON.stringify(config));
  run(process.execPath, [tsc, '-p', 'tsconfig.json'], directory);
}

function packedFiles(tarball) {
  return run('tar', ['-tzf', tarball])
    .split('\n')
    .filter(Boolean)
    .map((path) => path.replace(/^package\//, ''));
}

try {
  const [packed] = JSON.parse(
    run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', scratch], root),
  );
  const tarball = join(scratch, packed.filename);
  const files = packedFiles(tarball);
  const unwanted = files.filter((file) => /test|fixtures|demo|\.superpowers|tasks|docs/i.test(file));
  assert.deepEqual(unwanted, [], 'files that must not be published');

  // Without React, and without html-to-image either: the core needs neither.
  const core = project('core');
  install(core, tarball, '--legacy-peer-deps');
  rmSync(join(core, 'node_modules/html-to-image'), { recursive: true });
  assert.ok(!existsSync(join(core, 'node_modules/react')), 'react must not be installed here');
  for (const fixture of ['blastp-basic.txt', 'blastp-basic.xml']) {
    copyFileSync(join(root, 'fixtures/generated', fixture), join(core, fixture));
  }
  node(
    core,
    `
    import assert from 'node:assert/strict';
    import { readFileSync } from 'node:fs';
    import { loadReport, textParser, xmlParser } from 'blaster-react/core';

    for (const file of ['blastp-basic.txt', 'blastp-basic.xml']) {
      const report = loadReport(readFileSync(file, 'utf8'), { parsers: [textParser, xmlParser] });
      assert.ok(report.queries[0].hits.length > 0, file);
    }
    `,
  );
  const exported = node(
    core,
    `
    const core = await import('blaster-react/core');
    console.log(JSON.stringify(Object.keys(core)));
    `,
  );
  assert.deepEqual(
    JSON.parse(exported).sort(),
    [...PUBLIC_CORE_NAMES].sort(),
    'runtime exports of blaster-react/core',
  );
  // The Node example of the README.
  copyFileSync(join(root, 'examples/parse-report.mjs'), join(core, 'parse-report.mjs'));
  const printed = run(process.execPath, ['parse-report.mjs', 'blastp-basic.xml'], core);
  assert.match(printed, /\n {2}\S+\t[\d.]+\t\d+%\t\S+\n/, 'output of the Node example');
  writeFileSync(
    join(core, 'consumer.ts'),
    `import { loadReport, textParser, type BlastReport } from 'blaster-react/core';
export const report: BlastReport = loadReport('', { parsers: [textParser] });
`,
  );
  // No DOM lib: the core declarations must not need one.
  for (const module of ['nodenext', 'preserve']) {
    typecheck(core, ['consumer.ts'], { module, lib: ['es2022'] });
  }

  const react = project('react');
  install(
    react,
    tarball,
    ...['react', 'react-dom', '@types/react', '@types/react-dom'].map(installed),
  );
  node(
    react,
    `
    import assert from 'node:assert/strict';
    import { existsSync } from 'node:fs';
    import { fileURLToPath } from 'node:url';
    import { createElement } from 'react';
    import { renderToString } from 'react-dom/server';
    import * as main from 'blaster-react';
    import * as core from 'blaster-react/core';

    assert.equal(typeof main.BlastViewer, 'function');
    // One copy of the core, so that instanceof works across the two entries.
    assert.equal(main.BlastError, core.BlastError);
    assert.match(renderToString(createElement(main.BlastViewer, {})), /blaster-root/);
    const stylesheet = fileURLToPath(import.meta.resolve('blaster-react/styles.css'));
    assert.ok(existsSync(stylesheet), stylesheet);
    `,
  );

  // The React examples of the README, against the published declarations.
  const examples = readdirSync(join(root, 'examples')).filter((file) => file.endsWith('.tsx'));
  assert.ok(examples.length > 0);
  for (const file of examples) copyFileSync(join(root, 'examples', file), join(react, file));
  writeFileSync(join(react, 'css.d.ts'), "declare module '*.css';\n");
  for (const [module, moduleResolution] of [
    ['nodenext', 'nodenext'],
    ['preserve', 'bundler'],
  ]) {
    typecheck(react, ['css.d.ts', ...examples], {
      module,
      moduleResolution,
      jsx: 'react-jsx',
      lib: ['es2022', 'dom'],
    });
  }

  const dist = join(react, 'node_modules/blaster-react/dist');
  const emitted = (suffix) =>
    readdirSync(dist, { recursive: true })
      .filter((file) => file.endsWith(suffix))
      .map((file) => [file, readFileSync(join(dist, file), 'utf8')]);

  // Declared, imported or re-exported. The bare words are not enough: the public actions `selectHit`
  // and `selectQuery` are named like two of the internal selectors.
  const internal = new RegExp(`\\b(${INTERNAL_NAMES.join('|')})\\b`);
  const declared = new RegExp(
    `\\b(?:function|const|type|interface|class)\\s+(${INTERNAL_NAMES.join('|')})\\b`,
  );
  for (const [file, text] of emitted('.d.ts')) {
    assert.doesNotMatch(text, declared, `${file} declares an internal`);
    for (const [, names] of text.matchAll(/\b(?:import|export)\s*(?:type\s*)?\{([^}]*)\}/g)) {
      assert.doesNotMatch(names, internal, `${file} passes an internal on`);
    }
  }

  // Everything external stays external, and html-to-image is still loaded on demand.
  const imported = new Set();
  for (const [, text] of emitted('.js')) {
    for (const [, specifier] of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']+)["']/g)) {
      if (!specifier.startsWith('.')) imported.add(specifier);
    }
  }
  assert.deepEqual([...imported].sort(), ['html-to-image', 'react', 'react/jsx-runtime']);
  const scripts = emitted('.js')
    .map(([, text]) => text)
    .join('\n');
  assert.match(scripts, /\bimport\(["']html-to-image["']\)/);
  assert.doesNotMatch(scripts, /\bfrom\s*["']html-to-image["']/);

  console.log(`Package check passed: ${files.length} files, ${packed.size} bytes packed.`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
