import { describe, expect, it } from 'vitest';
import type { BlastReport, Hit, Hsp, Query } from '../domain/model';
import {
  initialViewState,
  selectHit,
  selectHsp,
  selectQuery,
  viewReducer,
  type ViewAction,
  type ViewState,
} from './viewState';

const hsp = (score: number): Hsp => ({
  score,
  eValue: 1e-10,
  identities: 1,
  positives: 1,
  gaps: 0,
  alignLength: 1,
  queryStart: 1,
  queryEnd: 1,
  subjectStart: 1,
  subjectEnd: 1,
  querySeq: 'A',
  midline: 'A',
  subjectSeq: 'A',
});

const hit = (id: string, ...hsps: Hsp[]): Hit => ({ id, description: id, length: 10, hsps });

const query = (id: string, ...hits: Hit[]): Query => ({ id, description: id, length: 10, hits });

const report: BlastReport = {
  queries: [
    query('q0', hit('a', hsp(1), hsp(2), hsp(3)), hit('b', hsp(4))),
    query('q1', hit('c', hsp(5))),
  ],
};

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

const state = (overrides: Partial<ViewState> = {}): ViewState =>
  deepFreeze({ ...initialViewState, report, ...overrides });

/** Toggled away from the defaults, with everything selected. */
const busy = () =>
  state({ queryIndex: 0, hitIndex: 0, hspIndex: 2, colorBy: 'evalue', palette: 'grayscale' });

const reduce = (from: ViewState, action: ViewAction) => viewReducer(from, deepFreeze(action));

describe('initialViewState', () => {
  it('has no report or hit, and colours by score', () => {
    expect(initialViewState).toEqual({
      report: null,
      queryIndex: 0,
      hitIndex: null,
      hspIndex: 0,
      colorBy: 'score',
      palette: 'color',
    });
  });
});

describe('viewReducer', () => {
  it('reportLoaded resets the selection and keeps colorBy and palette', () => {
    const next: BlastReport = { queries: [query('new')] };

    expect(reduce({ ...busy(), queryIndex: 1 }, { type: 'reportLoaded', report: next })).toEqual({
      report: next,
      queryIndex: 0,
      hitIndex: null,
      hspIndex: 0,
      colorBy: 'evalue',
      palette: 'grayscale',
    });
  });

  it('reportCleared returns to the initial state but keeps colorBy and palette', () => {
    expect(reduce(busy(), { type: 'reportCleared' })).toEqual({
      ...initialViewState,
      colorBy: 'evalue',
      palette: 'grayscale',
    });
  });

  it('reportCleared returns the same object when there is no report to clear', () => {
    const cleared = reduce(busy(), { type: 'reportCleared' });
    expect(viewReducer(cleared, { type: 'reportCleared' })).toBe(cleared);
    expect(viewReducer(initialViewState, { type: 'reportCleared' })).toBe(initialViewState);
  });

  it('querySelected resets the hit and HSP', () => {
    expect(reduce(busy(), { type: 'querySelected', index: 1 })).toEqual({
      ...busy(),
      queryIndex: 1,
      hitIndex: null,
      hspIndex: 0,
    });
  });

  it.each([-1, 2, 0.5, Number.NaN])('querySelected ignores the index %s', (index) => {
    const from = busy();

    expect(reduce(from, { type: 'querySelected', index })).toBe(from);
  });

  it.each([1, null])('hitSelected %s resets the HSP', (index) => {
    expect(reduce(busy(), { type: 'hitSelected', index })).toEqual({
      ...busy(),
      hitIndex: index,
      hspIndex: 0,
    });
  });

  it.each([-1, 2, 0.5, Number.NaN])('hitSelected ignores the index %s', (index) => {
    const from = busy();

    expect(reduce(from, { type: 'hitSelected', index })).toBe(from);
  });

  it('hitSelected checks the index against the selected query', () => {
    const from = state({ queryIndex: 1 });

    expect(reduce(from, { type: 'hitSelected', index: 1 })).toBe(from);
  });

  it.each([
    [0, 1, 1],
    [1, -1, 0],
    [1, 1, 2],
  ] as const)('hspPaged moves from %i by %i to %i', (hspIndex, delta, expected) => {
    const from = state({ hitIndex: 0, hspIndex });

    expect(reduce(from, { type: 'hspPaged', delta })).toEqual({ ...from, hspIndex: expected });
  });

  it.each([
    [0, -1],
    [2, 1],
  ] as const)('hspPaged stays at %i when paging by %i', (hspIndex, delta) => {
    const from = state({ hitIndex: 0, hspIndex });

    expect(reduce(from, { type: 'hspPaged', delta })).toBe(from);
  });

  it('hspPaged does nothing without a selected hit', () => {
    const from = state();

    expect(reduce(from, { type: 'hspPaged', delta: 1 })).toBe(from);
  });

  it.each<ViewAction>([
    { type: 'querySelected', index: 0 },
    { type: 'hitSelected', index: 0 },
    { type: 'hitSelected', index: null },
    { type: 'hspPaged', delta: 1 },
  ])('ignores $type (index $index) while there is no report', (action) => {
    const from = state({ report: null });

    expect(reduce(from, action)).toBe(from);
  });

  it('colorByToggled flips between score and evalue', () => {
    const once = reduce(state(), { type: 'colorByToggled' });

    expect(once.colorBy).toBe('evalue');
    expect(reduce(deepFreeze(once), { type: 'colorByToggled' }).colorBy).toBe('score');
  });

  it('paletteToggled flips between color and grayscale', () => {
    const once = reduce(state(), { type: 'paletteToggled' });

    expect(once.palette).toBe('grayscale');
    expect(reduce(deepFreeze(once), { type: 'paletteToggled' }).palette).toBe('color');
  });
});

describe('selectors', () => {
  it('return the selected query, hit and HSP', () => {
    const from = state({ hitIndex: 0, hspIndex: 1 });

    expect(selectQuery(from)).toBe(report.queries[0]);
    expect(selectHit(from)).toBe(report.queries[0]?.hits[0]);
    expect(selectHsp(from)).toBe(report.queries[0]?.hits[0]?.hsps[1]);
  });

  it('return null without a report', () => {
    const from = state({ report: null });

    expect([selectQuery(from), selectHit(from), selectHsp(from)]).toEqual([null, null, null]);
  });

  it('return no hit or HSP until a hit is selected', () => {
    const from = state();

    expect(selectQuery(from)).toBe(report.queries[0]);
    expect([selectHit(from), selectHsp(from)]).toEqual([null, null]);
  });
});
