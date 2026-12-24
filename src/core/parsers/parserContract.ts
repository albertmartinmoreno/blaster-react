/** Behaviour every `BlastParser` must share. Test support, not part of the published API. */
import { describe, expect, it } from 'vitest';
import type { BlastParser } from '../application/ports';
import { BlastParseError } from '../domain/errors';

export type ContractSamples = {
  /** Reports in the parser's own format. */
  readonly valid: readonly string[];
  /** Input the parser must refuse, such as reports in another format. */
  readonly foreign: readonly string[];
  /** A report whose queries matched nothing. */
  readonly noHits: string;
};

export function runParserContract(
  name: string,
  parser: BlastParser,
  { valid, foreign, noHits }: ContractSamples,
): void {
  const failure = (text: string): unknown => {
    try {
      parser.parse(text);
    } catch (error) {
      return error;
    }
    return undefined;
  };

  describe(`${name} parser contract`, () => {
    it('accepts its own reports', () => {
      expect(valid.length).toBeGreaterThan(0);
      for (const text of valid) expect(parser.canParse(text)).toBe(true);
    });

    it('does not claim foreign or empty input', () => {
      expect(foreign.length).toBeGreaterThan(0);
      for (const text of [...foreign, '']) expect(parser.canParse(text)).toBe(false);
    });

    it('throws a BlastParseError in its own format for foreign or empty input', () => {
      for (const text of [...foreign, '']) {
        const error = failure(text);
        expect(error).toBeInstanceOf(BlastParseError);
        expect((error as BlastParseError).format).toBe(parser.format);
      }
    });

    it('keeps a query that has no hits', () => {
      const { queries } = parser.parse(noHits);
      expect(queries.length).toBeGreaterThan(0);
      for (const query of queries) expect(query.hits).toEqual([]);
    });

    it('returns a new, equal report on every call', () => {
      for (const text of valid) {
        const first = parser.parse(text);
        const second = parser.parse(text);
        expect(second).toEqual(first);
        expect(second).not.toBe(first);
        expect(second.queries[0]).not.toBe(first.queries[0]);
      }
    });
  });
}
