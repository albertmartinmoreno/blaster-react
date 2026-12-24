import type { BlastReport } from '../domain/model';

/** Turns the text of one BLAST report format into the domain model. */
export interface BlastParser {
  readonly format: 'text' | 'xml';
  canParse(text: string): boolean;
  /** Throws `BlastParseError` when the report is incomplete or malformed. */
  parse(text: string): BlastReport;
}
