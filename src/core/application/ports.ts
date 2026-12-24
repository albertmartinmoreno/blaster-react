import type { BlastReport } from '../domain/model';

/** Turns the text of one BLAST report format into the domain model. */
export interface BlastParser {
  readonly format: 'text' | 'xml';
  canParse(text: string): boolean;
  /** Throws `BlastParseError` when the report is incomplete or malformed. */
  parse(text: string): BlastReport;
}

/** Draws a view as an image. `T` is whatever the adapter can draw, so the core never names it. */
export interface ImageExporter<T> {
  render(target: T, format: 'png' | 'jpeg'): Promise<Uint8Array>;
}

/** Hands a file over to the user. */
export interface FileSaver {
  save(file: { name: string; mimeType: string; data: Uint8Array | string }): Promise<void>;
}
