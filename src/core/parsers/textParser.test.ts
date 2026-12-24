import { describe, expect, it } from 'vitest';
import { BlastParseError } from '../domain/errors';
import { generated, read, runs as textRuns, tableComparison } from './testSupport';
import { textParser } from './textParser';

const basic = read('generated/blastp-basic.txt');
const parseRun = (run: string) => textParser.parse(read(`generated/${run}.txt`));

const withExpect = (value: string) =>
  textParser.parse(basic.replace('Expect = 0.0,', `Expect = ${value},`)).queries[0]?.hits[0]
    ?.hsps[0]?.eValue;

const failure = (text: string): BlastParseError => {
  try {
    textParser.parse(text);
  } catch (error) {
    expect(error).toBeInstanceOf(BlastParseError);
    return error as BlastParseError;
  }
  throw new Error('expected a BlastParseError');
};

describe('textParser.canParse', () => {
  it.each(generated.filter((f) => f.endsWith('.txt')))('accepts %s', (file) => {
    expect(textParser.canParse(read(`generated/${file}`))).toBe(true);
  });

  it.each(generated.filter((f) => f.endsWith('.xml')))('rejects %s', (file) => {
    expect(textParser.canParse(read(`generated/${file}`))).toBe(false);
  });

  it('rejects empty input and FASTA', () => {
    expect(textParser.canParse('')).toBe(false);
    expect(textParser.canParse('>seq1 a protein\nMKVLAT\n')).toBe(false);
  });
});

describe('textParser.parse', () => {
  it.each(textRuns)('characterizes %s', async (run) => {
    await expect(`${JSON.stringify(parseRun(run), null, 2)}\n`).toMatchFileSnapshot(
      `__snapshots__/${run}.text.json`,
    );
  });

  it.each(textRuns)('gives the upstream table rows for %s', (run) => {
    const { actual, expected } = tableComparison(textParser, run, 'txt');
    expect(actual).toEqual(expected);
  });

  it.each(textRuns)('gives equal-length alignment strings for %s', (run) => {
    for (const query of parseRun(run).queries) {
      for (const hsp of query.hits.flatMap((hit) => hit.hsps)) {
        expect(hsp.querySeq).toHaveLength(hsp.alignLength);
        expect(hsp.midline).toHaveLength(hsp.alignLength);
        expect(hsp.subjectSeq).toHaveLength(hsp.alignLength);
      }
    }
  });

  it('reads every query of a report', () => {
    expect(parseRun('blastp-two-queries').queries.map((q) => q.id)).toEqual([
      'pq_first',
      'pq_second',
    ]);
  });

  it('collects the queries of concatenated reports in order', () => {
    const parts = ['blastp-basic', 'blastp-two-queries'];
    const report = parts.map((run) => read(`generated/${run}.txt`)).join('');
    const { queries } = textParser.parse(report);
    expect(queries).toHaveLength(3);
    expect(queries).toEqual(parts.flatMap((run) => parseRun(run).queries));
  });

  it('keeps a query without hits', () => {
    const { queries } = parseRun('blastp-no-hits');
    expect(queries).toHaveLength(1);
    expect(queries[0]?.hits).toEqual([]);
  });

  it('keeps reverse strand coordinates', () => {
    const hsps = parseRun('blastn-reverse-strand').queries[0]?.hits.flatMap((hit) => hit.hsps);
    expect(hsps?.some((hsp) => hsp.subjectStart > hsp.subjectEnd)).toBe(true);
  });

  it.each([
    ['0.0', 0],
    ['1e-180', 1e-180],
    ['e-100', 1e-100],
  ])('reads the e-value %s', (text, value) => {
    expect(withExpect(text)).toBe(value);
  });

  it('reads sum-statistics e-values', () => {
    const text = basic.replace('Expect = 0.0,', 'Expect(2) = 3e-7,');
    expect(textParser.parse(text).queries[0]?.hits[0]?.hsps[0]?.eValue).toBe(3e-7);
  });

  /** Replaces the first occurrence, failing the test if the fixture no longer has it. */
  const damaged = (from: string, to: string) => {
    const report = basic.replace(from, to);
    expect(report).not.toBe(basic);
    return report;
  };

  it.each([
    ['a negative e-value', 'Expect = 0.0,', 'Expect = -1,'],
    ['an infinite e-value', 'Expect = 0.0,', 'Expect = 1e999,'],
    ['a negative score', 'Score = 499 bits', 'Score = -499 bits'],
    ['an infinite score', 'Score = 499 bits', 'Score = 1e999 bits'],
    ['more identities than columns', 'Identities = 246/280', 'Identities = 281/280'],
    ['negative identities', 'Identities = 246/280', 'Identities = -1/280'],
    ['fractional identities', 'Identities = 246/280', 'Identities = 24.6/280'],
    ['more positives than columns', 'Positives = 250/280', 'Positives = 281/280'],
    ['negative positives', 'Positives = 250/280', 'Positives = -1/280'],
    ['fractional positives', 'Positives = 250/280', 'Positives = 2.5/280'],
    ['positives without a total', 'Positives = 250/280', 'Positives = 250'],
    ['more gaps than columns', 'Gaps = 0/280', 'Gaps = 281/280'],
    ['negative gaps', 'Gaps = 0/280', 'Gaps = -1/280'],
    ['unreadable gaps', 'Gaps = 0/280', 'Gaps = ?/280'],
  ])('rejects %s', (_name, from, to) => {
    expect(failure(damaged(from, to)).line).toBeGreaterThan(1);
  });

  it('falls back only for Positives and Gaps fields that are absent', () => {
    const report = damaged(', Positives = 250/280 (89%), Gaps = 0/280 (0%)', '');
    expect(textParser.parse(report).queries[0]?.hits[0]?.hsps[0]).toMatchObject({
      identities: 246,
      positives: 246,
      gaps: 0,
    });
  });

  it('accepts "Length = N"', () => {
    const spaced = basic.replaceAll('Length=', 'Length = ');
    expect(spaced).not.toBe(basic);
    expect(textParser.parse(spaced)).toEqual(textParser.parse(basic));
  });

  it.each([
    ['CRLF', basic.replaceAll('\n', '\r\n')],
    ['CR', basic.replaceAll('\n', '\r')],
    ['BOM', `\uFEFF${basic}`],
    ['BOM and CRLF', `\uFEFF${basic.replaceAll('\n', '\r\n')}`],
  ])('ignores %s differences', (_name, variant) => {
    expect(textParser.canParse(variant)).toBe(true);
    expect(textParser.parse(variant)).toEqual(textParser.parse(basic));
  });

  it('skips subject feature notes before and between HSPs', () => {
    const text = read('generated/blastx-basic.txt');
    const noted = text.replace(
      /^ Score =/gm,
      ' Features in this part of subject sequence:\n   some protein\n\n Score =',
    );
    expect(textParser.parse(noted)).toEqual(textParser.parse(text));
  });

  it('reads alignment rows that are entirely gaps', () => {
    const text = [
      'Query= q',
      '',
      'Length=8',
      '',
      '>s subject',
      'Length=4',
      '',
      ' Score = 10.0 bits (20),  Expect = 1.0',
      ' Identities = 4/8 (50%), Positives = 4/8 (50%), Gaps = 4/8 (50%)',
      '',
      'Query  1  ACDE  4',
      '          ACDE',
      'Sbjct  1  ACDE  4',
      '',
      'Query  5  FGHI  8',
      '',
      'Sbjct     ----',
      '',
    ].join('\n');
    expect(textParser.parse(text).queries[0]?.hits[0]?.hsps[0]).toMatchObject({
      querySeq: 'ACDEFGHI',
      midline: 'ACDE    ',
      subjectSeq: 'ACDE----',
      subjectStart: 1,
      subjectEnd: 4,
    });
  });

  it.each([
    ['after a query line', /^Query {2}61 .*\n/m],
    ['after a midline', /^Query {2}61 .*\n.*\n/m],
    ['after a whole block', /^Query {2}61 .*\n.*\nSbjct.*\n/m],
    ['inside a query line', /^Query {2}61 {3}.{10}/m],
  ])('rejects a report truncated %s', (_name, lastKept) => {
    const match = lastKept.exec(basic);
    const truncated = basic.slice(0, (match?.index ?? 0) + (match?.[0].length ?? 0));
    expect(match).not.toBeNull();
    expect(failure(truncated).format).toBe('text');
  });

  it.each([
    ['before the first hit', /^>ps_close/m],
    ['after a hit header', /^ Score =/m],
  ])('rejects a report truncated %s', (_name, firstDropped) => {
    expect(failure(basic.slice(0, basic.search(firstDropped))).format).toBe('text');
  });

  it.each([
    ['missing', basic.replace('Length=280\n', '')],
    ['zero', basic.replace('Length=280', 'Length=0')],
  ])('rejects a %s query length', (_name, text) => {
    expect(failure(text).message).toMatch(/length/i);
  });

  it('keeps the midline of a block whose residues also occur in the word "Query"', () => {
    const text = [
      'Query= q',
      '',
      'Length=5',
      '',
      '>s subject',
      'Length=5',
      '',
      ' Score = 10.0 bits (20),  Expect = 1.0',
      ' Identities = 5/5 (100%), Positives = 5/5 (100%), Gaps = 0/5 (0%)',
      '',
      'Query  1  ACDE  4',
      '          ACDE',
      'Sbjct  1  ACDE  4',
      '',
      'Query  5  Q  5',
      '          Q',
      'Sbjct  5  Q  5',
      '',
    ].join('\n');
    expect(textParser.parse(text).queries[0]?.hits[0]?.hsps[0]?.midline).toBe('ACDEQ');
  });

  it.each([
    ['blastp subject', basic, /^(Sbjct {2}241 .* 28)0$/m],
    ['blastx subject', read('generated/blastx-basic.txt'), /^(Sbjct {2}181 .* 20)0$/m],
    ['blastx query', read('generated/blastx-basic.txt'), /^(Query {2}566 .* 62)5$/m],
  ])('rejects a cut %s coordinate', (_name, report, row) => {
    const match = row.exec(report);
    expect(match).not.toBeNull();
    const before = report.slice(0, match?.index);
    const cutLine = before.split('\n').length;
    // The row loses its last digit; the rest of the report is untouched.
    const error = failure(report.replace(row, '$1'));
    expect(error.format).toBe('text');
    expect(error.line).toBe(cutLine);
  });

  it('rejects a report that ends inside its last coordinate', () => {
    const match = /^Sbjct {2}241 .* 28/m.exec(basic);
    expect(match).not.toBeNull();
    const truncated = basic.slice(0, (match?.index ?? 0) + (match?.[0].length ?? 0));
    expect(failure(truncated).message).toMatch(/coordinates/i);
  });

  it('allows three bases per residue only where a frame is reported', () => {
    const tripled = basic.replace(/^(Query {2}1 .*) 60$/m, '$1 180');
    expect(tripled).not.toBe(basic);
    expect(failure(tripled).message).toMatch(/coordinates/i);
  });

  it('handles a huge run of asterisks quickly', () => {
    const text = `Query= q\n\nLength=8\n\n${'*'.repeat(2 * 1024 * 1024)}\n`;
    const start = performance.now();
    expect(() => textParser.parse(text)).toThrow(BlastParseError);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it.each([
    ['in the query header', 'Query= q\n'],
    ['in a hit', 'Query= q\n\nLength=8\n\n'],
  ])('rejects thousands of ">" lines without a "Length=" %s', (_name, start) => {
    const report = start + '>x\n'.repeat(200_000);
    const time = performance.now();
    expect(failure(report).message).toMatch(/length/i);
    expect(performance.now() - time).toBeLessThan(500);
  });

  it('does not lend the length of the first hit to a query that has none', () => {
    const text = 'Query= q\n\n>s subject\nLength=4\n\n***** No hits found *****\n';
    expect(failure(text).message).toMatch(/length/i);
  });

  // BLAST+ wraps the `Query=` line at 68 characters; each case is how it breaks such a line.
  const full = 'i'.repeat(68);
  const short = 'i'.repeat(40);
  it.each([
    ['a token cut at the width', full, 'rest of it', `${full}rest of it`],
    ['a token cut after a hyphen', `${short}-`, 'x'.repeat(30), `${short}-${'x'.repeat(30)}`],
    ['a token cut after a comma', `${short},`, 'x'.repeat(30), `${short},${'x'.repeat(30)}`],
    ['a space after a short line', short, 'x'.repeat(30), `${short} ${'x'.repeat(30)}`],
    ['a space after a hyphen, before a word that fits', `${short}-`, 'or so', `${short}- or so`],
    ['a space after a comma, before a word that fits', `${short},`, 'strain 2', `${short}, strain 2`],
    // A comma would have been preferred to the hyphen, had BLAST+ cut the token.
    ['a space after a hyphen, behind a comma', `a,${short}-`, 'x'.repeat(30), `a,${short}- ${'x'.repeat(30)}`],
    ['a space after a full line of several words', `a ${'i'.repeat(66)}`, 'more', `a ${'i'.repeat(66)} more`],
    ['a space after a full line with a comma', `a,${'i'.repeat(66)}`, 'more', `a,${'i'.repeat(66)} more`],
  ])('unwraps a query title broken by %s', (_name, first, second, description) => {
    const text = `Query= ${first}\n${second}\n\nLength=8\n\n***** No hits found *****\n`;
    expect(textParser.parse(text).queries[0]?.description).toBe(description);
  });

  it('unwraps a token that runs over three lines', () => {
    const lines = ['abc,', `${'x'.repeat(40)}-`, 'y'.repeat(40)];
    const text = `Query= ${lines.join('\n')}\n\nLength=8\n\n***** No hits found *****\n`;
    expect(textParser.parse(text).queries[0]?.description).toBe(lines.join(''));
  });

  it('rejects text without a query', () => {
    expect(failure('nothing to see').format).toBe('text');
  });

  it('reports the line of a broken statistic', () => {
    const error = failure(basic.replace('Identities = 246/280', 'Identities = ?'));
    expect(error.line).toBeGreaterThan(1);
  });
});
