import { describe, expect, it } from 'vitest';
import { residueColor } from './residues';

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
