import { describe, expect, it } from 'vitest';
import { BlastParseError, UnsupportedFormatError } from '../domain/errors';
import { loadReport } from './loadReport';
import { fakeParser } from './testFakes';

const thrownBy = (run: () => unknown): unknown => {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error('Expected a throw');
};

describe('loadReport', () => {
  it('parses with the first parser that accepts the text, and only that one', () => {
    const report = { queries: [{ id: 'a', description: 'a', length: 9, hits: [] }] };
    const rejecting = fakeParser({ accepts: false });
    const first = fakeParser({ report });
    const second = fakeParser();

    expect(loadReport('input', { parsers: [rejecting, first, second] })).toBe(report);
    expect(first.parsed).toEqual(['input']);
    expect(rejecting.parsed).toEqual([]);
    expect(second.parsed).toEqual([]);
  });

  it.each([
    ['no parser accepts the text', [fakeParser({ accepts: false })]],
    ['there are no parsers', []],
  ])('throws UnsupportedFormatError when %s', (_, parsers) => {
    expect(() => loadReport('input', { parsers })).toThrow(UnsupportedFormatError);
  });

  it('rethrows a BlastParseError unchanged', () => {
    const error = new BlastParseError('cut short', 'xml', 3);
    const parsers = [fakeParser({ error })];

    expect(thrownBy(() => loadReport('input', { parsers }))).toBe(error);
  });

  it('wraps any other error in a BlastParseError that keeps the cause', () => {
    const cause = new TypeError('boom');
    const parsers = [fakeParser({ format: 'xml', error: cause })];

    const error = thrownBy(() => loadReport('input', { parsers }));

    expect(error).toBeInstanceOf(BlastParseError);
    expect(error).toMatchObject({ format: 'xml', cause });
  });

  it('throws BlastParseError for a report without queries', () => {
    const parsers = [fakeParser({ format: 'xml', report: { queries: [] } })];

    const error = thrownBy(() => loadReport('input', { parsers }));

    expect(error).toBeInstanceOf(BlastParseError);
    expect(error).toMatchObject({ format: 'xml' });
  });
});
