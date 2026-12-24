export type { BlastParser } from './application/ports';
export { hspQueryRange, mergeOverlappingRanges, queryCover } from './domain/coverage';
export type { Range } from './domain/coverage';
export {
  BlastError,
  BlastLoadError,
  BlastParseError,
  ExportError,
  UnsupportedFormatError,
} from './domain/errors';
export type { BlastReport, Hit, Hsp, Query } from './domain/model';
export { residueColor } from './domain/residues';
export { BUCKET_COLORS, BUCKET_LABELS, eValueBucket, scoreBucket } from './domain/scoring';
export type { Bucket } from './domain/scoring';
export { summarizeHit } from './domain/summary';
export type { HitSummary } from './domain/summary';
export { normalizeText } from './parsers/normalize';
export { textParser } from './parsers/textParser';
export { xmlParser } from './parsers/xmlParser';
