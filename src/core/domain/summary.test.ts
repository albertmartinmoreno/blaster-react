import { describe, expect, it } from 'vitest';
import type { Hit, Hsp } from './model';
import { summarizeHit } from './summary';

const hsp = (overrides: Partial<Hsp>): Hsp => ({
  score: 50,
  eValue: 1e-5,
  identities: 40,
  positives: 45,
  gaps: 0,
  alignLength: 50,
  queryStart: 1,
  queryEnd: 50,
  subjectStart: 1,
  subjectEnd: 50,
  querySeq: 'A',
  midline: 'A',
  subjectSeq: 'A',
  ...overrides,
});

const hit = (hsps: readonly Hsp[]): Hit => ({ id: 'h', description: 'd', length: 300, hsps });

const weak = hsp({});
const strong = hsp({
  score: 120,
  eValue: 1e-30,
  identities: 90,
  alignLength: 100,
  queryStart: 101,
  queryEnd: 200,
});

describe('summarizeHit', () => {
  it('derives the table values from all HSPs', () => {
    expect(summarizeHit(hit([weak, strong]), 200)).toEqual({
      maxScore: 120,
      totalScore: 170,
      queryCover: 75,
      eValue: 1e-30,
      identityPercent: 90,
    });
  });

  it('rounds the identity percentage', () => {
    const summary = summarizeHit(hit([hsp({ identities: 2, alignLength: 3 })]), 200);
    expect(summary.identityPercent).toBe(67);
  });

  it.each([
    [999, 99],
    [1000, 100],
    [995, 99],
    [994, 99],
  ])('reports %i of 1000 identities as %i percent, keeping 100 for a full match', (identities, percent) => {
    const summary = summarizeHit(hit([hsp({ identities, alignLength: 1000 })]), 200);
    expect(summary.identityPercent).toBe(percent);
  });

  it('takes identity from the first of equally scored HSPs', () => {
    const tied = hsp({ identities: 10 });
    expect(summarizeHit(hit([weak, tied]), 200).identityPercent).toBe(80);
  });

  it('gives neutral values for a hit without HSPs', () => {
    expect(summarizeHit(hit([]), 200)).toEqual({
      maxScore: 0,
      totalScore: 0,
      queryCover: 0,
      eValue: Infinity,
      identityPercent: 0,
    });
  });
});
