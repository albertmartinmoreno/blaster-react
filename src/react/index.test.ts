import { describe, expect, expectTypeOf, it } from 'vitest';
import * as entry from './index';
import type { BlastReportState, BlastSelection, BlastViewerProps } from './index';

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

  // Checked by `npm run typecheck`: types leave nothing to look for at run time.
  it('names what the hooks return and what the viewer takes', () => {
    expectTypeOf(entry.useBlastReport).returns.toEqualTypeOf<BlastReportState>();
    expectTypeOf(entry.useBlastSelection).returns.toEqualTypeOf<BlastSelection>();
    expectTypeOf(entry.BlastViewer).parameter(0).toEqualTypeOf<BlastViewerProps>();
  });
});
