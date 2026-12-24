import { describe, expect, it } from 'vitest';
import { BUCKET_COLORS, BUCKET_LABELS, eValueBucket, scoreBucket } from './scoring';

describe('scoreBucket', () => {
  it.each([
    [39.9, 1],
    [40, 2],
    [49.9, 2],
    [50, 3],
    [80, 4],
    [199.9, 4],
    [200, 5],
  ])('score %s is bucket %s', (score, bucket) => {
    expect(scoreBucket(score)).toBe(bucket);
  });
});

describe('eValueBucket', () => {
  it.each([
    [101, 1],
    [100, 2],
    [1.5, 2],
    [1, 3],
    [0.011, 3],
    [0.01, 4],
    [0.00002, 4],
    [0.00001, 5],
    [0, 5],
  ])('e-value %s is bucket %s', (eValue, bucket) => {
    expect(eValueBucket(eValue)).toBe(bucket);
  });
});

describe('bucket constants', () => {
  it('lists one color per bucket in each palette', () => {
    expect(BUCKET_COLORS.color).toEqual(['#5C6D7E', '#9B59B6', '#5CACE2', '#57D68D', '#C0392B']);
    expect(BUCKET_COLORS.grayscale).toEqual(['#BCBCBC', '#989898', '#747474', '#565656', '#343434']);
  });

  it('lists one label per bucket in each mode', () => {
    expect(BUCKET_LABELS.score).toEqual(['<40', '40-50', '50-80', '80-200', '>=200']);
    expect(BUCKET_LABELS.evalue).toEqual(['>100', '100-1', '1-1e-2', '1e-2-1e-5', '<1e-5']);
  });
});
