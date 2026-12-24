import { describe, expect, it } from 'vitest';
import {
  formatEValue,
  formatPercent,
  formatScore,
  formatTotalScore,
  matchPercent,
} from './format';

describe('formatScore', () => {
  it.each([
    [778.56, '778.6'],
    [385, '385'],
    [73.2, '73.2'],
    [99.96, '100'],
  ])('writes %f as %s', (score, text) => {
    expect(formatScore(score)).toBe(text);
  });
});

describe('formatTotalScore', () => {
  it.each([
    [759, '759.0'],
    [759.44, '759.4'],
  ])('writes %f as %s', (score, text) => {
    expect(formatTotalScore(score)).toBe(text);
  });
});

describe('formatEValue', () => {
  it.each([
    [0, '0'],
    [1.49743e-110, '1.5e-110'],
    [1e-30, '1.0e-30'],
    [0.00099, '9.9e-4'],
    [0.001, '0.001'],
    [0.5, '0.5'],
    [8.97039, '8.97'],
    [9, '9'],
    [1234, '1230'],
  ])('writes %f as %s', (eValue, text) => {
    expect(formatEValue(eValue)).toBe(text);
  });
});

describe('matchPercent', () => {
  it.each([
    [2, 3, 67],
    [999, 1000, 99],
    [995, 1000, 99],
    [994, 1000, 99],
    [1000, 1000, 100],
    [0, 1000, 0],
  ])('gives %i of %i as %i percent, keeping 100 for all of them', (count, total, percent) => {
    expect(matchPercent(count, total)).toBe(percent);
  });
});

describe('formatPercent', () => {
  it('appends a percent sign', () => {
    expect(formatPercent(99)).toBe('99%');
  });
});
