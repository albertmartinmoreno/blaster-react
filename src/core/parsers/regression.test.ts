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
