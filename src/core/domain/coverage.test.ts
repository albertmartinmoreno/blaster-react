import { describe, expect, it } from 'vitest';
import { hspQueryRange, mergeOverlappingRanges, queryCover } from './coverage';
import type { Hsp } from './model';

const hsp = (queryStart: number, queryEnd: number): Hsp => ({
  score: 50,
  eValue: 1e-5,
  identities: 1,
  positives: 1,
  gaps: 0,
  alignLength: 1,
  queryStart,
  queryEnd,
  subjectStart: 1,
  subjectEnd: 1,
  querySeq: 'A',
  midline: 'A',
  subjectSeq: 'A',
});

describe('hspQueryRange', () => {
  it('keeps a forward range', () => {
    expect(hspQueryRange(hsp(10, 90))).toEqual({ start: 10, end: 90 });
  });

  it('normalizes a reversed range', () => {
    expect(hspQueryRange(hsp(90, 10))).toEqual({ start: 10, end: 90 });
  });
});

describe('mergeOverlappingRanges', () => {
  it('merges overlapping ranges and keeps disjoint ones', () => {
    expect(
      mergeOverlappingRanges([
        { start: 1, end: 50 },
        { start: 40, end: 80 },
        { start: 100, end: 120 },
      ]),
    ).toEqual([
      { start: 1, end: 80 },
      { start: 100, end: 120 },
    ]);
  });

  it('keeps touching ranges separate', () => {
    const touching = [
      { start: 1, end: 50 },
      { start: 50, end: 80 },
    ];
    expect(mergeOverlappingRanges(touching)).toEqual(touching);
  });

  it('sorts unordered input and absorbs contained ranges', () => {
    expect(
      mergeOverlappingRanges([
        { start: 40, end: 45 },
        { start: 100, end: 120 },
        { start: 1, end: 80 },
      ]),
    ).toEqual([
      { start: 1, end: 80 },
      { start: 100, end: 120 },
    ]);
  });

  it('keeps the outer end when several ranges fall inside or extend it', () => {
    expect(
      mergeOverlappingRanges([
        { start: 1, end: 80 },
        { start: 10, end: 20 },
        { start: 50, end: 90 },
      ]),
    ).toEqual([{ start: 1, end: 90 }]);
  });

  it('returns an empty list for no ranges', () => {
    expect(mergeOverlappingRanges([])).toEqual([]);
  });

  it('does not mutate its input', () => {
    const input = [
      { start: 40, end: 80 },
      { start: 1, end: 50 },
    ];
    const copy = structuredClone(input);
    mergeOverlappingRanges(input);
    expect(input).toEqual(copy);
  });
});

describe('queryCover', () => {
  it('truncates each range percentage before summing', () => {
    expect(queryCover([hsp(1, 50), hsp(101, 133)], 200)).toBe(41);
  });

  it('counts overlapping and reversed HSPs once', () => {
    expect(queryCover([hsp(1, 60), hsp(100, 41)], 200)).toBe(50);
  });

  it('is 0 without HSPs', () => {
    expect(queryCover([], 200)).toBe(0);
  });
});
