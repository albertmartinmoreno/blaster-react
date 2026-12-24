import { describe, expect, it } from 'vitest';
import { BlastParseError } from '../domain/errors';
import type { Hsp } from '../domain/model';
import { read, runs, tableComparison } from './testSupport';
import { textParser } from './textParser';
import { xmlParser } from './xmlParser';

const basic = read('generated/blastp-basic.xml');
const parseRun = (run: string) => xmlParser.parse(read(`generated/${run}.xml`));
const firstHit = (report: string) => xmlParser.parse(report).queries[0]?.hits[0];

const failure = (report: string): BlastParseError => {
  try {
    xmlParser.parse(report);
  } catch (error) {
    expect(error).toBeInstanceOf(BlastParseError);
    expect((error as BlastParseError).format).toBe('xml');
    return error as BlastParseError;
  }
  throw new Error('expected a BlastParseError');
};

/** Replaces the first occurrence, failing the test if the fixture no longer has it. */
const damaged = (from: string | RegExp, to: string, report = basic) => {
  const result = report.replace(from, to);
  expect(result).not.toBe(report);
  return result;
};

describe('xmlParser.parse', () => {
  it.each(runs)('characterizes %s', async (run) => {
    await expect(`${JSON.stringify(parseRun(run), null, 2)}\n`).toMatchFileSnapshot(
      `__snapshots__/${run}.xml.json`,
    );
  });

  it.each(runs)('gives the upstream table rows for %s', (run) => {
    const { actual, expected } = tableComparison(xmlParser, run, 'xml');
    expect(actual).toEqual(expected);
  });

  it.each([
    ['on a single line', basic.replace(/>\s*\n\s*</g, '><').replace(/\n$/, '')],
    ['re-indented with tabs', basic.replace(/^( *)/gm, (_, spaces: string) => `\t\t${spaces}`)],
    ['with CRLF and a BOM', `\uFEFF${basic.replaceAll('\n', '\r\n')}`],
    ['with space inside its tags', basic.replace(/<(\/?Hi[^<>]*)>/g, '<$1\n  >')],
  ])('reads a report %s', (_name, variant) => {
    expect(variant).not.toBe(basic);
    expect(xmlParser.canParse(variant)).toBe(true);
    expect(xmlParser.parse(variant)).toEqual(xmlParser.parse(basic));
  });

  it.each([
    ['the same report twice', ['blastp-basic', 'blastp-basic'], 2],
    ['two different reports', ['blastp-basic', 'blastp-two-queries'], 3],
  ])('collects the queries of %s, concatenated, in order', (_name, parts, count) => {
    const report = parts.map((run) => read(`generated/${run}.xml`)).join('');
    const { queries } = xmlParser.parse(report);
    expect(queries).toHaveLength(count);
    expect(queries).toEqual(parts.flatMap((run) => parseRun(run).queries));
  });

  it.each([
    ['an unclosed <Hit>', damaged('</Hit>', '')],
    ['no iterations', '<BlastOutput></BlastOutput>'],
    ['no closing root', damaged('</BlastOutput>', '')],
  ])('rejects a concatenation whose second report has %s', (_name, second) => {
    failure(basic + second);
  });

  // The NCBI DTD makes the element optional: a query without it matched nothing.
  const HIT_LIST = /<Iteration_hits>[\s\S]*?<\/Iteration_hits>\n/;

  it('reads a query without <Iteration_hits> as one without hits', () => {
    const report = damaged(HIT_LIST, '', read('generated/blastp-no-hits.xml'));
    const { queries } = xmlParser.parse(report);
    expect(queries).toHaveLength(1);
    expect(queries[0]?.hits).toEqual([]);
  });

  it('keeps every query when one of them has no <Iteration_hits>', () => {
    const report = damaged(HIT_LIST, '', read('generated/blastp-two-queries.xml'));
    const [first, second] = parseRun('blastp-two-queries').queries;
    expect(xmlParser.parse(report).queries).toEqual([{ ...first, hits: [] }, second]);
  });

  it('rejects hits that are not inside <Iteration_hits>', () => {
    const report = damaged('<Iteration_hits>', '');
    const untagged = damaged('</Iteration_hits>', '', report);
    expect(untagged).toContain('<Hit>');
    expect(failure(untagged).message).toContain('Iteration_hits');
  });

  it('does not claim BLAST XML2', () => {
    expect(xmlParser.canParse('<?xml version="1.0"?>\n<BlastOutput2>')).toBe(false);
  });

  it('decodes XML entities', () => {
    const report = damaged(
      '<Hit_def>close homolog</Hit_def>',
      '<Hit_def>a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos; &#65;&#x42; &amp;lt;</Hit_def>',
    );
    expect(firstHit(report)?.description).toBe(`ps_close a & b <c> "d" 'e' AB &lt;`);
  });

  it('does not read an escaped tag in a definition as markup', () => {
    const report = damaged('close homolog', '&lt;/Hit&gt; &lt;Hit&gt;');
    expect(firstHit(report)?.description).toBe('ps_close </Hit> <Hit>');
  });

  /** Replaces what BLAST XML says about the name of the first hit. */
  const named = (id: string, definition: string, accession = 'x') => {
    const report = [
      ['Hit_id', id],
      ['Hit_def', definition],
      ['Hit_accession', accession],
    ].reduce(
      (xml, [tag, value]) =>
        xml.replace(new RegExp(`<${tag}>[^<]*</${tag}>`), `<${tag}>${value}</${tag}>`),
      basic,
    );
    const hit = firstHit(report);
    return { id: hit?.id, description: hit?.description };
  };

  // Each pair is what BLAST+ 2.17 prints on the `>` line of the text report for that `Hit_id`.
  it.each([
    ['ref|NP_000002.3|', 'NP_000002.3'],
    ['gb|AAA12345.1|', 'AAA12345.1'],
    ['emb|CAA12345.1|', 'CAA12345.1'],
    ['sp|Q99999.2|NAME_X', 'Q99999.2'],
    ['sp|P0DTC2|', 'P0DTC2'],
    ['tr|A0A000|A0A000_X', 'A0A000'],
    ['gi|129295|ref|NP_000001.1|', 'NP_000001.1'],
    ['gi|7|sp|P01013|OVAX_CHICK', 'P01013'],
    ['gi|555', 'gi|555'],
    ['pir||S12345', 'pir||S12345'],
    ['prf||0806162A', 'prf||0806162A'],
    ['pdb|1ABC|a', '1ABC_a'],
    ['pat|US|5474796|1', 'US5474796_1'],
    ['gnl|mydb|abc123', 'mydb:abc123'],
    ['contig_7', 'contig_7'],
    ['NZ_ABC123.1', 'NZ_ABC123.1'],
  ])('names the hit %s as the text report does: %s', (id, printed) => {
    expect(named(id, 'a title')).toEqual({ id: printed, description: `${printed} a title` });
  });

  it('rewrites the ids of merged definitions, and only those', () => {
    expect(named('XP_1.1', 'merged A &gt;gb|AAB00001.1| merged B, x &gt;y').description).toBe(
      'XP_1.1 merged A AAB00001.1 merged B, x >y',
    );
  });

  it.each([
    ['a database without parsed ids', 'gnl|BL_ORD_ID|0', '0'],
    ['a search against -subject', 'sp|P12345|AATM_RABIT', 'Subject_1'],
  ])('takes the whole line from the definition for %s', (_name, id, accession) => {
    expect(named(id, 'sp|P12345|AATM_RABIT transferase', accession)).toEqual({
      id: 'sp|P12345|AATM_RABIT',
      description: 'sp|P12345|AATM_RABIT transferase',
    });
  });

  it('names an untitled hit by its id', () => {
    expect(named('contig_7', 'No definition line')).toEqual({
      id: 'contig_7',
      description: 'contig_7',
    });
  });

  it('swaps the query coordinates of a negative frame', () => {
    const hsps = parseRun('blastx-basic').queries[0]?.hits.flatMap((hit) => hit.hsps) ?? [];
    expect(hsps.map((h) => [h.queryStart, h.queryEnd])).toContainEqual([528, 424]);
  });

  it('swaps the subject coordinates of a negative frame written in ascending order', () => {
    const report = damaged('<Hsp_hit-frame>0<', '<Hsp_hit-frame>-2<');
    const hsp = firstHit(report)?.hsps[0];
    expect(hsp?.subjectStart).toBeGreaterThan(hsp?.subjectEnd ?? Infinity);
  });

  it('keeps minus strand coordinates that are already descending', () => {
    const hsp = parseRun('blastn-reverse-strand').queries[0]?.hits[0]?.hsps[0];
    expect([hsp?.subjectStart, hsp?.subjectEnd]).toEqual([498, 51]);
  });

  it.each([
    ['unclosed <Hit>', damaged('</Hit>', '')],
    ['unclosed last <Hit>', damaged(/<\/Hit>(?![\s\S]*<\/Hit>)/, '')],
    ['unopened </Hit>', damaged('<Hit>', '')],
    ['unclosed <Hsp>', damaged('</Hsp>', '')],
    ['unclosed <Iteration>', damaged('</Iteration>', '')],
    ['truncation', basic.slice(0, basic.indexOf('<Hsp_hseq>') + 40)],
    ['missing closing root', damaged('</BlastOutput>', '')],
    ['no iterations', '<BlastOutput></BlastOutput>'],
    ['hit without HSPs', damaged(/<Hit_hsps>[\s\S]*?<\/Hit_hsps>/, '<Hit_hsps></Hit_hsps>')],
    ['missing query definition', damaged(/<Iteration_query-def>.*\n/, '')],
    ['zero query length', damaged('<Iteration_query-len>280<', '<Iteration_query-len>0<')],
    ['missing hit id', damaged(/<Hit_id>.*\n/, '')],
    ['missing bit score', damaged(/<Hsp_bit-score>.*\n/, '')],
    ['empty e-value', damaged(/<Hsp_evalue>[^<]*</, '<Hsp_evalue><')],
    ['cut coordinate', damaged(/<Hsp_query-to>\d+</, '<Hsp_query-to><')],
    ['non-numeric identity', damaged(/<Hsp_identity>\d+</, '<Hsp_identity>many<')],
    ['short sequence', damaged(/<Hsp_hseq>./, '<Hsp_hseq>')],
    ['short midline', damaged(/<Hsp_midline>./, '<Hsp_midline>')],
  ])('rejects a report with %s', (_name, report) => {
    failure(report);
  });

  /** Replaces the content of the first `<tag>` element. */
  const holding = (tag: string, value: string) =>
    damaged(new RegExp(`<${tag}>[^<]*<`), `<${tag}>${value}<`);

  it.each([
    ['Hsp_evalue', '-1'],
    ['Hsp_evalue', '1e999'],
    ['Hsp_evalue', 'Infinity'],
    ['Hsp_bit-score', '-5'],
    ['Hsp_bit-score', '0x10'],
    ['Hsp_identity', '-5'],
    ['Hsp_identity', '1.5'],
    ['Hsp_identity', '281'],
    ['Hsp_positive', '-1'],
    ['Hsp_positive', '281'],
    ['Hsp_gaps', '-1'],
    ['Hsp_gaps', '0.5'],
    ['Hsp_gaps', '281'],
    ['Hsp_align-len', '0x118'],
    ['Hsp_query-from', '0x1'],
    ['Hsp_query-to', '280.5'],
    ['Hsp_hit-from', '-5'],
    ['Hsp_hit-to', '2e2'],
    ['Hit_len', '0x10'],
    ['Iteration_query-len', '280.0'],
  ])('rejects <%s> holding %s', (tag, value) => {
    expect(failure(holding(tag, value)).message).toContain(tag);
  });

  it('accepts counts equal to the alignment length', () => {
    const report = ['Hsp_identity', 'Hsp_positive', 'Hsp_gaps'].reduce(
      (xml, tag) => damaged(new RegExp(`<${tag}>[^<]*<`), `<${tag}>280<`, xml),
      basic,
    );
    expect(firstHit(report)?.hsps[0]).toMatchObject({ identities: 280, positives: 280, gaps: 280 });
  });

  it.each([
    ['of "<"', '<'.repeat(2 * 1024 * 1024)],
    ['of "<Hit>"', '<Hit>'.repeat((2 * 1024 * 1024) / 5)],
    [
      'of "<" inside a report',
      `<BlastOutput><Iteration>${'<'.repeat(2 * 1024 * 1024)}</Iteration></BlastOutput>`,
    ],
    [
      'of unclosed hits inside a report',
      `<BlastOutput><Iteration><Iteration_hits>${'<Hit>'.repeat(400_000)}`,
    ],
    ['of spaces inside a tag', `<BlastOutput>${'<Iteration '.repeat(200_000)}`],
  ])('handles a huge run %s quickly', (_name, report) => {
    const start = performance.now();
    expect(() => xmlParser.parse(report)).toThrow(BlastParseError);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

const exactFields = ({ score, eValue, ...rest }: Hsp) => {
  void score;
  void eValue;
  return rest;
};

/**
 * The e-value as BLAST+ rounds it for the text report: one significant digit when small, so the
 * two formats can differ by up to 50% while standing for the same number.
 */
function asPrinted(eValue: number): number {
  if (eValue < 0.0009) return Number(eValue.toExponential(0));
  const decimals = eValue < 0.1 ? 3 : eValue < 1 ? 2 : eValue < 10 ? 1 : 0;
  return Number(eValue.toFixed(decimals));
}

describe('text and XML parsers', () => {
  it.each(runs)('agree on %s', (run) => {
    const text = textParser.parse(read(`generated/${run}.txt`)).queries;
    const xml = parseRun(run).queries;
    const shape = (queries: typeof xml) =>
      queries.map(({ id, description, length, hits }) => ({
        id,
        description,
        length,
        hits: hits.map((hit) => ({
          id: hit.id,
          description: hit.description,
          length: hit.length,
          hsps: hit.hsps.map(exactFields),
        })),
      }));
    expect(shape(xml)).toEqual(shape(text));

    const xmlHsps = xml.flatMap((q) => q.hits).flatMap((hit) => hit.hsps);
    text
      .flatMap((q) => q.hits)
      .flatMap((hit) => hit.hsps)
      .forEach((printed, i) => {
        const precise = xmlHsps[i] as Hsp;
        expect(Math.abs(printed.score - precise.score)).toBeLessThan(1);
        if (printed.eValue === 0) {
          expect(precise.eValue).toBeLessThan(1e-179);
        } else {
          expect(printed.eValue).toBe(asPrinted(precise.eValue));
        }
      });
  });
});
