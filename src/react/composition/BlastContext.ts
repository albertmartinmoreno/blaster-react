import { createContext, useContext } from 'react';
import type { BlastError, BlastReport, Hit, Hsp, Query } from '../../core/index';
import type { BlastServices } from './createBlastServices';

export type BlastReportState = {
  readonly status: 'idle' | 'loading' | 'ready' | 'error';
  readonly report: BlastReport | null;
  readonly error: BlastError | null;
};

export type BlastSelectionActions = {
  selectQuery(index: number): void;
  selectHit(index: number | null): void;
  pageHsp(delta: 1 | -1): void;
  toggleColorBy(): void;
  togglePalette(): void;
};

/**
 * Written out rather than derived from the view state, which is internal to the core and left out of
 * its published declarations.
 */
export type BlastSelection = BlastSelectionActions & {
  readonly queryIndex: number;
  readonly hitIndex: number | null;
  readonly hspIndex: number;
  readonly colorBy: 'score' | 'evalue';
  readonly palette: 'color' | 'grayscale';
  readonly query: Query | null;
  readonly hit: Hit | null;
  readonly hsp: Hsp | null;
};

export type BlastContextValue = {
  readonly load: BlastReportState;
  readonly selection: BlastSelection;
  readonly services: BlastServices;
  /** Passes an error to the `onError` prop. */
  notifyError(error: BlastError): void;
};

export const BlastContext = createContext<BlastContextValue | null>(null);

export function useBlastContext(): BlastContextValue {
  const value = useContext(BlastContext);
  if (!value) throw new Error('Blast hooks must be used inside <BlastProvider>');
  return value;
}
