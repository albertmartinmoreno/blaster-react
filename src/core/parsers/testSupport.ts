/** Fixture access and golden-row comparison shared by the parser tests. */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BlastParser } from '../application/ports';
import type { Query } from '../domain/model';
import { summarizeHit } from '../domain/summary';

// A path, not `new URL(…, import.meta.url)`, which Vite turns into an http URL under jsdom.
const fixtures = join(dirname(fileURLToPath(import.meta.url)), '../../../fixtures');

export const read = (path: string) => readFileSync(join(fixtures, path), 'utf8');

export const generated = readdirSync(join(fixtures, 'generated'));

export const runs = generated.filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4));

type GoldenRow = {
  description: string;
  maxScore: string;
  totalScore: string;
  queryCover: string;
  eValue: string;
  identities: string;
};
type Golden = { queries: { length: number; rows: GoldenRow[] }[] };

const tableRows = (query: Query) =>
  query.hits.map((hit) => {
    const summary = summarizeHit(hit, query.length);
    return {
      description: hit.description,
      maxScore: summary.maxScore,
      totalScore: Number(summary.totalScore.toFixed(1)),
      queryCover: summary.queryCover,
      eValue: summary.eValue,
      identities: summary.identityPercent,
    };
  });

const numeric = (row: GoldenRow) => ({
  description: row.description,
  maxScore: Number(row.maxScore),
  totalScore: Number(row.totalScore),
  queryCover: Number(row.queryCover.replace('%', '')),
  eValue: Number(row.eValue),
  identities: Number(row.identities.replace('%', '')),
});

/** The table rows a parser gives for a run, next to the ones upstream renders. */
export function tableComparison(parser: BlastParser, run: string, extension: 'txt' | 'xml') {
  const name = run === 'blastp-no-hits' ? run : `${run}.${parser.format}`;
  const golden: Golden = JSON.parse(read(`golden/${name}.json`));
  const { queries } = parser.parse(read(`generated/${run}.${extension}`));
  return {
    actual: queries.map((q) => ({ length: q.length, rows: tableRows(q) })),
    expected: golden.queries.map((q) => ({ length: q.length, rows: q.rows.map(numeric) })),
  };
}
