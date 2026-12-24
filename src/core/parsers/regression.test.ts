/** Real reports, in `fixtures/regression/`, of searches that once broke a parser. */
import { describe, expect, it } from 'vitest';
import { expectSameReport, read } from './testSupport';
import { textParser } from './textParser';
import { xmlParser } from './xmlParser';

/** Both reports of a run, checked against each other; the text one is returned. */
function bothFormats(run: string) {
  const text = textParser.parse(read(`regression/${run}.txt`)).queries;
  const xml = xmlParser.parse(read(`regression/${run}.xml`)).queries;
  expectSameReport(text, xml);
  return text;
}

describe('a title that wraps before " >"', () => {
  it('keeps a query title whole', () => {
    expect(read('regression/blastp-gt-query-title.txt')).toMatch(/^>gi\|333\|/m);
    const [query] = bothFormats('blastp-gt-query-title');
    expect(query).toMatchObject({
      id: 'gt_query',
      description:
        'gt_query first title >gi|222|gb|AAB00002.1| second title >gi|333|emb|CAA00003.1| third title',
      length: 150,
    });
    expect(query?.hits.map((hit) => hit.id)).toEqual(['gtq_close', 'gtq_far']);
  });

  it('keeps subject titles whole, and the hits apart', () => {
    const report = read('regression/blastp-gt-subject-title.txt');
    expect(report).toMatch(/^>gi\|222\|/m);
    expect(report).toMatch(/^>gi\|555\|/m);
    const [query] = bothFormats('blastp-gt-subject-title');
    expect(query?.hits.map((hit) => [hit.id, hit.description, hit.length])).toEqual([
      [
        'gi|111|ref|NP_000111.1|',
        'gi|111|ref|NP_000111.1| first merged protein of the hypothetical >gi|222|gb|AAB00002.1| second title, the same sequence under its other name >gi|333|emb|CAA00003.1| third title',
        150,
      ],
      [
        'gi|444|ref|NP_000444.1|',
        'gi|444|ref|NP_000444.1| another merged protein, longer superfamily >gi|555|gb|AAB00005.1| its twin',
        150,
      ],
      ['gi|666|ref|NP_000666.1|', 'gi|666|ref|NP_000666.1| a plain subject', 150],
    ]);
  });
});

describe('a search run with -parse_deflines', () => {
  it('takes the query ids from <Iteration_query-ID> in XML, as the text report shows them', () => {
    const queries = bothFormats('blastp-parse-deflines');
    expect(queries.map(({ id, description, length }) => [id, description, length])).toEqual([
      ['pdl_bare', 'pdl_bare', 150],
      ['pdl_nohit', 'pdl_nohit just random', 120],
    ]);
    expect(queries.map((q) => q.hits.map((hit) => hit.id))).toEqual([
      ['pdl_close', 'pdl_far'],
      [],
    ]);
  });
});

describe('ids longer than a line', () => {
  it('joins what BLAST+ cut in two, and only that', () => {
    const report = read('regression/blastp-long-id.txt');
    // Cut at the width, and after a hyphen: neither leaves a space behind.
    expect(report).toMatch(/_scaffold_000123_\nsample_ABC-2024-11_bin\.42/);
    expect(report).toMatch(/-contig-7-\nlength-987654/);

    const queries = bothFormats('blastp-long-id');
    const node =
      'NODE_12345_length_987654_cov_12.345678_pilon_round3_scaffold_000123_sample_ABC-2024-11_bin.42_contig_7_query';
    const assembly =
      'assembly-of-sample-ABC-2024-11-bin-42-scaffold-000123-contig-7-length-987654-coverage-12.345678-polished';
    expect(queries.map(({ id, description }) => [id, description])).toEqual([
      [node, `${node} some description here`],
      [assembly, `${assembly} a hyphenated id`],
      [
        'lq_wrapped',
        'lq_wrapped a hypothetical protein of the synthetic test organism, strain 1, chromosome II, whose description goes on over several lines in the N- or C- terminal region and ends here',
      ],
    ]);
  });

  it('reads a subject id longer than a line, which BLAST+ never cuts', () => {
    const id =
      'NODE_98765_length_123456_cov_99.000001_pilon_round3_scaffold_000456_sample_XYZ-2024-12_bin.7_contig_3_subject';
    const [query] = bothFormats('blastp-long-id');
    expect(query?.hits.map((hit) => [hit.id, hit.description])).toEqual([
      [id, `${id} a subject with a very long id`],
      ['lq_far', 'lq_far an ordinary subject'],
    ]);
  });
});
