/** The public API of the core: everything that `blaster-react/core` exports. */
export { loadReport } from './application/loadReport';
export type { BlastParser, FileSaver, ImageExporter } from './application/ports';
export { hspQueryRange, mergeOverlappingRanges, queryCover } from './domain/coverage';
export type { Range } from './domain/coverage';
export {
  BlastError,
  BlastLoadError,
  BlastParseError,
  ExportError,
  UnsupportedFormatError,
} from './domain/errors';
export { formatEValue, formatPercent, formatScore, formatTotalScore } from './domain/format';
export type { BlastReport, Hit, Hsp, Query } from './domain/model';
export { residueColor, residueTextColor } from './domain/residues';
export { BUCKET_COLORS, BUCKET_LABELS, eValueBucket, scoreBucket } from './domain/scoring';
export type { Bucket } from './domain/scoring';
export { summarizeHit } from './domain/summary';
export type { HitSummary } from './domain/summary';
export { textParser } from './parsers/textParser';
export { xmlParser } from './parsers/xmlParser';
