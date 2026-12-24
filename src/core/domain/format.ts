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

export function formatPercent(percent: number): string {
  return `${percent}%`;
}
