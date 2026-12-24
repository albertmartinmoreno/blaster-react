import { act, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import type { BlastReport, Hit, Hsp, Query } from '../../core/index';
import { BlastProvider } from '../composition/BlastProvider';
import type { BlastServices } from '../composition/createBlastServices';

export const hsp = (
  queryStart: number,
  queryEnd: number,
  { score = 100, eValue = 1e-30 }: Partial<Pick<Hsp, 'score' | 'eValue'>> = {},
): Hsp => ({
  score,
  eValue,
  identities: 1,
  positives: 1,
  gaps: 0,
  alignLength: 1,
  queryStart,
  queryEnd,
  subjectStart: 1,
  subjectEnd: 1,
  querySeq: 'A',
  midline: 'A',
  subjectSeq: 'A',
});

export const hit = (description: string, ...hsps: Hsp[]): Hit => ({
  id: description,
  description,
  length: 100,
  hsps,
});

export const query = (description: string, length: number, ...hits: Hit[]): Query => ({
  id: `${description}-id`,
  description,
  length,
  hits,
});

export function fakeServices(...queries: Query[]) {
  return {
    loadReport: vi.fn((): BlastReport => ({ queries })),
    exportTableCsv: vi.fn<BlastServices['exportTableCsv']>(async () => {}),
    exportView: vi.fn<BlastServices['exportView']>(async () => {}),
  };
}

/** Renders inside a provider and waits for the source to load. */
export async function renderLoaded(
  children: ReactNode,
  services: BlastServices,
  source: string | null = 'report',
) {
  const view = render(
    <BlastProvider source={source} services={services}>
      {children}
    </BlastProvider>,
  );
  await act(async () => {});
  return view;
}
