/**
 * The core as the React layer sees it: the public API, and what the two layers share internally.
 * The package publishes `public.ts` alone.
 */
export * from './public';

// ---------------------------------------------------------------------------
// Internal: used by the React layer. Not part of the documented API.
// ---------------------------------------------------------------------------

/** @internal */
export { buildTableCsv, exportTableCsv } from './application/exportTableCsv';
/** @internal */
export { matchPercent } from './domain/format';
/** @internal */
export { exportView } from './application/exportView';
/** @internal */
export {
  initialViewState,
  selectHit,
  selectHsp,
  selectQuery,
  viewReducer,
} from './application/viewState';
/** @internal */
export type { ViewAction, ViewState } from './application/viewState';
