import type { BlastReport, Hit, Hsp, Query } from '../domain/model';

/** What the viewer is showing: the report, the selection within it and how hits are coloured. */
export type ViewState = {
  readonly report: BlastReport | null;
  readonly queryIndex: number;
  readonly hitIndex: number | null;
  readonly hspIndex: number;
  readonly colorBy: 'score' | 'evalue';
  readonly palette: 'color' | 'grayscale';
};

export type ViewAction =
  | { readonly type: 'reportLoaded'; readonly report: BlastReport }
  | { readonly type: 'reportCleared' }
  | { readonly type: 'querySelected'; readonly index: number }
  | { readonly type: 'hitSelected'; readonly index: number | null }
  | { readonly type: 'hspPaged'; readonly delta: 1 | -1 }
  | { readonly type: 'colorByToggled' }
  | { readonly type: 'paletteToggled' };

export const initialViewState: ViewState = {
  report: null,
  queryIndex: 0,
  hitIndex: null,
  hspIndex: 0,
  colorBy: 'score',
  palette: 'color',
};

export const selectQuery = (state: ViewState): Query | null =>
  state.report?.queries[state.queryIndex] ?? null;

export const selectHit = (state: ViewState): Hit | null =>
  state.hitIndex === null ? null : (selectQuery(state)?.hits[state.hitIndex] ?? null);

export const selectHsp = (state: ViewState): Hsp | null =>
  selectHit(state)?.hsps[state.hspIndex] ?? null;

const isIndexOf = (list: readonly unknown[], index: number) =>
  Number.isInteger(index) && index >= 0 && index < list.length;

/** A selection that does not exist in the report returns the state object unchanged. */
export function viewReducer(state: ViewState, action: ViewAction): ViewState {
  const { colorBy, palette } = state;
  switch (action.type) {
    case 'reportLoaded':
      return { ...initialViewState, report: action.report, colorBy, palette };
    case 'reportCleared':
      // The same object when there is nothing to clear, so that it costs no render.
      return state.report ? { ...initialViewState, colorBy, palette } : state;
    case 'querySelected':
      if (!state.report || !isIndexOf(state.report.queries, action.index)) return state;
      return { ...state, queryIndex: action.index, hitIndex: null, hspIndex: 0 };
    case 'hitSelected': {
      const query = selectQuery(state);
      if (!query || (action.index !== null && !isIndexOf(query.hits, action.index))) return state;
      return { ...state, hitIndex: action.index, hspIndex: 0 };
    }
    case 'hspPaged': {
      const hit = selectHit(state);
      const hspIndex = state.hspIndex + action.delta;
      if (!hit || !isIndexOf(hit.hsps, hspIndex)) return state;
      return { ...state, hspIndex };
    }
    case 'colorByToggled':
      return { ...state, colorBy: colorBy === 'score' ? 'evalue' : 'score' };
    case 'paletteToggled':
      return { ...state, palette: palette === 'color' ? 'grayscale' : 'color' };
  }
}
