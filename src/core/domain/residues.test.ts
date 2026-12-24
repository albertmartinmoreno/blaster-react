import { describe, expect, it } from 'vitest';
import { residueColor, residueTextColor } from './residues';

describe('residueColor', () => {
  it.each([
    ['A', '#DBFA60'],
    ['C', '#F9FA60'],
    ['D', '#F9605F'],
    ['E', '#F9609C'],
    ['F', '#5FF99D'],
    ['G', '#F9BC5F'],
    ['H', '#609DF9'],
    ['I', '#99F95A'],
    ['K', '#A062FF'],
    ['L', '#7EF960'],
    ['M', '#63FF63'],
    ['N', '#D95DF9'],
    ['P', '#F9DA60'],
    ['Q', '#F955D8'],
    ['R', '#5360FB'],
    ['S', '#F97E60'],
    ['T', '#FFA563'],
    ['V', '#C0F86B'],
    ['W', '#FDD9F9'],
    ['Y', '#60F9DA'],
  ])('colors %s as upstream does', (residue, color) => {
    expect(residueColor(residue)).toBe(color);
  });

  it.each(['-', 'X', 'a', '', 'constructor'])('is white for %j', (char) => {
    expect(residueColor(char)).toBe('#FFFFFF');
  });
});

/** WCAG 2.x, written out here so that the implementation is not checked against itself. */
function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
}

describe('residueTextColor', () => {
  it.each([...'ACDEFGHIKLMNPQRSTVWY'])('is readable on the colour of %s', (residue) => {
    const ratio = contrast(residueColor(residue), residueTextColor(residue));
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('is white on arginine and black on alanine', () => {
    expect(residueTextColor('R')).toBe('#FFFFFF');
    expect(residueTextColor('A')).toBe('#000000');
  });

  it.each(['-', 'X', 'a', ''])('is black for uncoloured %j', (char) => {
    expect(residueTextColor(char)).toBe('#000000');
  });
});
