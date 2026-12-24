import { BlastError, BlastParseError, UnsupportedFormatError } from '../domain/errors';
import type { BlastReport } from '../domain/model';
import type { BlastParser } from './ports';

/**
 * Parses the text with the first parser that accepts it. Throws `UnsupportedFormatError` when none
 * does, and `BlastParseError` when the report cannot be read or holds no queries.
 */
export function loadReport(text: string, deps: { parsers: readonly BlastParser[] }): BlastReport {
  const parser = deps.parsers.find((candidate) => candidate.canParse(text));
  if (!parser) throw new UnsupportedFormatError('Not a supported BLAST report');
  const report = parseWith(parser, text);
  if (report.queries.length === 0) {
    throw new BlastParseError('The report has no queries', parser.format);
  }
  return report;
}

function parseWith(parser: BlastParser, text: string): BlastReport {
  try {
    return parser.parse(text);
  } catch (error) {
    if (error instanceof BlastError) throw error;
    throw new BlastParseError('The report could not be parsed', parser.format, undefined, {
      cause: error,
    });
  }
}
