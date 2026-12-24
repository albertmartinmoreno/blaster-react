/** Fixture access and golden-row comparison shared by the parser tests. */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import type { BlastParser } from '../application/ports';
import type { Hsp, Query } from '../domain/model';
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

const exactFields = ({ score, eValue, ...rest }: Hsp) => {
  void score;
  void eValue;
  return rest;
};

/**
 * The e-value as BLAST+ rounds it for the text report: one significant digit when small, so the
 * two formats can differ by up to 50% while standing for the same number.
 */
function asPrinted(eValue: number): number {
  if (eValue < 0.0009) return Number(eValue.toExponential(0));
  const decimals = eValue < 0.1 ? 3 : eValue < 1 ? 2 : eValue < 10 ? 1 : 0;
  return Number(eValue.toFixed(decimals));
}

/** The text and XML reports of one search hold the same data, each at its own precision. */
export function expectSameReport(text: readonly Query[], xml: readonly Query[]) {
  const shape = (queries: readonly Query[]) =>
    queries.map(({ id, description, length, hits }) => ({
      id,
      description,
      length,
      hits: hits.map((hit) => ({
        id: hit.id,
        description: hit.description,
        length: hit.length,
        hsps: hit.hsps.map(exactFields),
      })),
    }));
  expect(shape(xml)).toEqual(shape(text));

  const hsps = (queries: readonly Query[]) =>
    queries.flatMap((q) => q.hits).flatMap((hit) => hit.hsps);
  const xmlHsps = hsps(xml);
  hsps(text).forEach((printed, i) => {
    const precise = xmlHsps[i] as Hsp;
    expect(Math.abs(printed.score - precise.score)).toBeLessThan(1);
    if (printed.eValue === 0) {
      expect(precise.eValue).toBeLessThan(1e-179);
    } else {
      expect(printed.eValue).toBe(asPrinted(precise.eValue));
    }
  });
}
