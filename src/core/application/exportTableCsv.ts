import { ExportError } from '../domain/errors';
import { formatEValue, formatPercent, formatScore, formatTotalScore } from '../domain/format';
import type { Query } from '../domain/model';
import { summarizeHit } from '../domain/summary';
import type { FileSaver } from './ports';

const HEADER = ['Description', 'Max score', 'Total score', 'Query cover', 'E value', 'Identities'];

/** Spreadsheets run a cell that starts like this as a formula. */
const FORMULA_START = /^[=+\-@\t\r\n]/;
const NEEDS_QUOTES = /[",\r\n]|^\s|\s$/;

const csvField = (value: string) =>
  NEEDS_QUOTES.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

/** Descriptions come from the report, so they are not trusted to be plain text. */
const guardFormula = (value: string) => (FORMULA_START.test(value) ? `'${value}` : value);

/** The hit table of a query as CSV. */
export function buildTableCsv(query: Query): string {
  const rows = query.hits.map((hit) => {
    const summary = summarizeHit(hit, query.length);
    return [
      guardFormula(hit.description),
      formatScore(summary.maxScore),
      formatTotalScore(summary.totalScore),
      formatPercent(summary.queryCover),
      formatEValue(summary.eValue),
      formatPercent(summary.identityPercent),
    ];
  });
  return [HEADER, ...rows].map((row) => `${row.map(csvField).join(',')}\r\n`).join('');
}

export async function exportTableCsv(query: Query, deps: { fileSaver: FileSaver }): Promise<void> {
  const data = buildTableCsv(query);
  try {
    await deps.fileSaver.save({
      name: 'alignments-table.csv',
      mimeType: 'text/csv;charset=utf-8',
      data,
    });
  } catch (error) {
    if (error instanceof ExportError) throw error;
    throw new ExportError('Could not export the table', { cause: error });
  }
}
