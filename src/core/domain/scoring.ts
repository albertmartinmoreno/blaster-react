/** 1 is the weakest match, 5 the strongest. */
export type Bucket = 1 | 2 | 3 | 4 | 5;

export function scoreBucket(score: number): Bucket {
  if (score < 40) return 1;
  if (score < 50) return 2;
  if (score < 80) return 3;
  if (score < 200) return 4;
  return 5;
}

export function eValueBucket(eValue: number): Bucket {
  if (eValue > 100) return 1;
  if (eValue > 1) return 2;
  if (eValue > 0.01) return 3;
  if (eValue > 0.00001) return 4;
  return 5;
}

/** Indexed by `bucket - 1`. */
export const BUCKET_LABELS: {
  readonly score: readonly string[];
  readonly evalue: readonly string[];
} = {
  score: ['<40', '40-50', '50-80', '80-200', '>=200'],
  evalue: ['>100', '100-1', '1-1e-2', '1e-2-1e-5', '<1e-5'],
};

/** Indexed by `bucket - 1`. */
export const BUCKET_COLORS: {
  readonly color: readonly string[];
  readonly grayscale: readonly string[];
} = {
  color: ['#5C6D7E', '#9B59B6', '#5CACE2', '#57D68D', '#C0392B'],
  grayscale: ['#BCBCBC', '#989898', '#747474', '#565656', '#343434'],
};
