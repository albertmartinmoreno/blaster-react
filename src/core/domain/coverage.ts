import type { Hsp } from './model';

export type Range = {
  readonly start: number;
  readonly end: number;
};

export function hspQueryRange(hsp: Hsp): Range {
  return {
    start: Math.min(hsp.queryStart, hsp.queryEnd),
    end: Math.max(hsp.queryStart, hsp.queryEnd),
  };
}

/** Merges ranges that share a residue; ranges that are merely adjacent stay separate. */
export function mergeOverlappingRanges(ranges: readonly Range[]): Range[] {
  const merged: Range[] = [];
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) {
      merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, range.end) };
    } else {
      merged.push(range);
    }
  }
  return merged;
}

/**
 * Percentage of the query covered, truncated per merged range as upstream does, and at most 100.
 * Unlike upstream, a residue that two ranges share is counted once.
 */
export function queryCover(hsps: readonly Hsp[], queryLength: number): number {
  const cover = mergeOverlappingRanges(hsps.map(hspQueryRange)).reduce(
    (sum, { start, end }) => sum + Math.trunc((100 * (end - start + 1)) / queryLength),
    0,
  );
  return Math.min(cover, 100);
}
