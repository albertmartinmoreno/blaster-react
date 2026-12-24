const RESIDUE_COLORS: ReadonlyMap<string, string> = new Map([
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
]);

export function residueColor(char: string): string {
  return RESIDUE_COLORS.get(char) ?? '#FFFFFF';
}

/** WCAG 2.x relative luminance of a `#RRGGBB` colour. */
function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = parseInt(color.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** Black or white, whichever contrasts more with the colour of the residue. */
export function residueTextColor(char: string): '#000000' | '#FFFFFF' {
  const background = luminance(residueColor(char));
  const withBlack = (background + 0.05) / 0.05;
  const withWhite = 1.05 / (background + 0.05);
  return withBlack >= withWhite ? '#000000' : '#FFFFFF';
}
