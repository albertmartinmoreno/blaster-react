import { describe, expect, it } from 'vitest';
import * as entry from './index';

describe('the package entry', () => {
  it('exports the components, the hooks and the public core, and no internals', () => {
    expect(Object.keys(entry).sort()).toEqual(
      [
        'AlignmentsGraphic',
        'AlignmentsTable',
        'BlastProvider',
        'BlastViewer',
        'QuerySelector',
        'SingleAlignment',
        'createBlastServices',
        'useBlastReport',
        'useBlastSelection',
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
        'normalizeText',
        'queryCover',
        'residueColor',
        'residueTextColor',
        'scoreBucket',
        'summarizeHit',
        'textParser',
        'xmlParser',
      ].sort(),
    );
  });
});
