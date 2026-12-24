import { queryCover } from './coverage';
import type { Hit, Hsp } from './model';

export type HitSummary = {
  readonly maxScore: number;
  readonly totalScore: number;
  readonly queryCover: number;
  readonly eValue: number;
  readonly identityPercent: number;
};

export function summarizeHit(hit: Hit, queryLength: number): HitSummary {
  let best: Hsp | undefined;
  let totalScore = 0;
  let eValue = Infinity;
  for (const hsp of hit.hsps) {
    if (!best || hsp.score > best.score) best = hsp;
    totalScore += hsp.score;
    eValue = Math.min(eValue, hsp.eValue);
  }
  return {
    maxScore: best?.score ?? 0,
    totalScore,
    queryCover: queryCover(hit.hsps, queryLength),
    eValue,
    identityPercent: best ? percentIdentity(best) : 0,
  };
}

/** Rounds as BLAST prints it: 100 only when every residue matches. */
function percentIdentity({ identities, alignLength }: Hsp): number {
  const percent = Math.round((100 * identities) / alignLength);
  return percent === 100 && identities < alignLength ? 99 : percent;
}
