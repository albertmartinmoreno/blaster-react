/** How table values are written, shared by the table view and the CSV export. */

/** At most one decimal. */
export function formatScore(score: number): string {
  return String(Number(score.toFixed(1)));
}

export function formatTotalScore(score: number): string {
  return score.toFixed(1);
}

export function formatEValue(eValue: number): string {
  if (eValue === 0) return '0';
  if (eValue < 0.001) return eValue.toExponential(1);
  return String(Number(eValue.toPrecision(3)));
}

/**
 * A count of alignment columns as a percentage, rounded as BLAST prints it: 100 only when it is all
 * of them.
 */
export function matchPercent(count: number, total: number): number {
  const percent = Math.round((100 * count) / total);
  return percent === 100 && count < total ? 99 : percent;
}

export function formatPercent(percent: number): string {
  return `${percent}%`;
}
