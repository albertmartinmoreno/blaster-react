// Runs upstream BlasterJS in jsdom over fixtures/generated/ and records the rows
// of the table it renders.
//
// Usage: node scripts/capture-golden.mjs <path to upstream lib/index.js>
import { readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';

const upstreamPath = process.argv[2];
if (!upstreamPath) {
  console.error('Usage: node scripts/capture-golden.mjs <path to upstream lib/index.js>');
  process.exit(1);
}
const upstream = readFileSync(upstreamPath, 'utf8');
const generated = new URL('../fixtures/generated/', import.meta.url);
const golden = new URL('../fixtures/golden/', import.meta.url);

const IDS = {
  multipleAlignments: 'blast-multiple-alignments',
  alignmentsTable: 'blast-alignments-table',
  singleAlignment: 'blast-single-alignment',
};
const COLUMNS = ['description', 'maxScore', 'totalScore', 'queryCover', 'eValue', 'identities'];

/** Loads upstream into a fresh page: its options object is shared between instances. */
function loadUpstream(errors) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => errors.push(error.cause?.message ?? error.message));
  const divs = Object.values(IDS).map((id) => `<div id="${id}"></div>`).join('');
  const { window } = new JSDOM(`<!DOCTYPE html><head></head><body>${divs}</body>`, {
    runScripts: 'outside-only',
    virtualConsole,
  });
  window.alert = (message) => errors.push(`alert: ${message}`);
  // Stand-ins for upstream's two CommonJS helpers, so nothing has to be installed.
  window.require = (name) => {
    if (name === 'js-class') {
      return (proto) => {
        proto.constructor.prototype = proto;
        return proto.constructor;
      };
    }
    if (name === 'js-extend') return { extend: window.Object.assign };
    throw new Error(`Unexpected upstream dependency: ${name}`);
  };
  window.module = { exports: {} };
  window.eval(upstream);
  return window;
}

// Upstream parses inside a FileReader callback and gives no completion signal.
async function waitForRender(window, errors) {
  const view = window.document.getElementById(IDS.multipleAlignments);
  for (let waited = 0; waited < 5000; waited += 10) {
    if (view.hasChildNodes() || errors.length > 0) break;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** The query length as printed at the end of the graphic's ruler. */
function readLength(document) {
  const queryBar = [...document.querySelectorAll('#alignments-container > div')].find(
    (div) => div.firstElementChild?.textContent === 'QUERY',
  );
  const ticks = [...queryBar.nextElementSibling.children[1].children];
  return Number(ticks.map((tick) => tick.textContent).filter(Boolean).at(-1));
}

function readQuery(document) {
  const rows = [...document.querySelectorAll(`#${IDS.alignmentsTable} tbody tr`)].map((row) =>
    Object.fromEntries(COLUMNS.map((column, i) => [column, row.cells[i].textContent])),
  );
  const view = document.getElementById(IDS.multipleAlignments);
  if (rows.length === 0 && !view.textContent.includes('***NO HITS FOUND***')) {
    throw new Error('no table rows and no "no hits" message');
  }
  return { length: readLength(document), rows };
}

async function capture(content) {
  const errors = [];
  const window = loadUpstream(errors);
  const { document } = window;
  new window.module.exports({ string: content, ...IDS });
  await waitForRender(window, errors);

  const queryCount = document.querySelectorAll(`#${IDS.multipleAlignments} option`).length || 1;
  const queries = [];
  for (let i = 0; i < queryCount && errors.length === 0; i++) {
    if (i > 0) {
      const select = document.querySelector(`#${IDS.multipleAlignments} select`);
      select.value = String(i);
      select.onchange();
    }
    if (errors.length === 0) queries.push(readQuery(document));
  }
  window.close();
  if (errors.length > 0) throw new Error(errors.join('; '));
  return { queries };
}

const serialize = (value) => `${JSON.stringify(value, null, 2)}\n`;

rmSync(golden, { recursive: true, force: true });
mkdirSync(golden, { recursive: true });

const names = readdirSync(generated)
  .filter((file) => file.endsWith('.txt'))
  .map((file) => file.slice(0, -'.txt'.length))
  .sort();

let failed = false;
for (const name of names) {
  const results = {};
  for (const [label, extension] of [['text', 'txt'], ['xml', 'xml']]) {
    try {
      results[label] = serialize(await capture(readFileSync(new URL(`${name}.${extension}`, generated), 'utf8')));
    } catch (error) {
      failed = true;
      console.error(`${name}.${extension}: upstream failed: ${error.message}`);
    }
  }
  const { text, xml } = results;
  if (text && text === xml) {
    writeFileSync(new URL(`${name}.json`, golden), text);
    console.log(`${name}: text and XML agree`);
  } else {
    for (const [label, json] of Object.entries(results)) {
      writeFileSync(new URL(`${name}.${label}.json`, golden), json);
    }
    console.log(`${name}: wrote ${Object.keys(results).join(' and ') || 'nothing'} separately`);
  }
}
process.exitCode = failed ? 1 : 0;
