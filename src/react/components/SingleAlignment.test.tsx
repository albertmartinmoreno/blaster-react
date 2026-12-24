import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { read, runs } from '../../core/parsers/testSupport';
import { ExportError, residueColor, textParser, type Hit, type Hsp } from '../../core/index';
import { useBlastSelection } from '../hooks/useBlastSelection';
import { SingleAlignment, splitAlignment } from './SingleAlignment';
import { fakeServices, hit, hsp, query, renderLoaded } from './testSupport';

/** An ungapped, forward HSP, with anything overridden. */
function alignment(querySeq: string, overrides: Partial<Hsp> = {}): Hsp {
  const length = querySeq.replaceAll('-', '').length;
  return {
    ...hsp(1, length),
    subjectStart: 1,
    subjectEnd: length,
    querySeq,
    midline: querySeq,
    subjectSeq: querySeq,
    alignLength: querySeq.length,
    identities: querySeq.length,
    positives: querySeq.length,
    ...overrides,
  };
}

const coordinates = (value: Hsp, lineLength: number) =>
  splitAlignment(value, lineLength).map(({ query, subject }) => [
    query.start,
    query.end,
    subject.start,
    subject.end,
  ]);

describe('splitAlignment', () => {
  it('splits into blocks, the last one shorter', () => {
    const blocks = splitAlignment(alignment('ACDEFGHIKL', { midline: 'AC+ FGHIKL' }), 4);
    expect(blocks.map((block) => block.query.sequence)).toEqual(['ACDE', 'FGHI', 'KL']);
    expect(blocks.map((block) => block.midline)).toEqual(['AC+ ', 'FGHI', 'KL']);
    expect(blocks.map((block) => block.subject.sequence)).toEqual(['ACDE', 'FGHI', 'KL']);
    expect(coordinates(alignment('ACDEFGHIKL'), 4)).toEqual([
      [1, 4, 1, 4],
      [5, 8, 5, 8],
      [9, 10, 9, 10],
    ]);
  });

  it('does not advance on gaps', () => {
    const value = alignment('AC--EF', {
      queryStart: 10,
      queryEnd: 13,
      subjectSeq: 'ACDEE-',
      subjectStart: 1,
      subjectEnd: 5,
    });
    expect(coordinates(value, 3)).toEqual([
      [10, 11, 1, 3],
      [12, 13, 4, 5],
    ]);
  });

  it('gives no coordinates to a row of gaps only', () => {
    const value = alignment('ACD---EF', {
      queryEnd: 5,
      subjectSeq: '---GHIKL',
      subjectStart: 20,
      subjectEnd: 16,
    });
    expect(coordinates(value, 3)).toEqual([
      [1, 3, undefined, undefined],
      [undefined, undefined, 20, 18],
      [4, 5, 17, 16],
    ]);
  });

  it('counts down when the start is past the end', () => {
    const value = alignment('ACGTACGT', { subjectStart: 100, subjectEnd: 93 });
    expect(coordinates(value, 3)).toEqual([
      [1, 3, 100, 98],
      [4, 6, 97, 95],
      [7, 8, 94, 93],
    ]);
  });

  it('counts three units per residue on a translated side', () => {
    const value = alignment('MKV-L', {
      queryStart: 2,
      queryEnd: 13,
      subjectSeq: 'MKVAL',
      subjectStart: 30,
      subjectEnd: 16,
    });
    expect(coordinates(value, 2)).toEqual([
      [2, 7, 30, 25],
      [8, 10, 24, 19],
      [11, 13, 18, 16],
    ]);
  });

  it('counts one per residue when the coordinates do not fit, ending as reported', () => {
    const value = alignment('ACDEF', { queryStart: 1, queryEnd: 12, subjectEnd: 2 });
    expect(coordinates(value, 2)).toEqual([
      [1, 2, 1, 2],
      [3, 4, 3, 4],
      [5, 12, 5, 2],
    ]);
  });

  it.each(runs)('gives the coordinates printed in %s', (run) => {
    const text = read(`generated/${run}.txt`);
    const printed = [...text.matchAll(/^(?:Query|Sbjct)\s+(?:(\d+)\s+(\S+)\s+(\d+)|(-+))\s*$/gm)];
    const computed = textParser
      .parse(text)
      .queries.flatMap((q) => q.hits)
      .flatMap((h) => h.hsps)
      .flatMap((value) => splitAlignment(value, 60))
      .flatMap((block) => [block.query, block.subject]);
    expect(computed).toEqual(
      printed.map(([, start, sequence, end, gaps]) =>
        gaps
          ? { sequence: gaps }
          : { sequence, start: Number(start), end: Number(end) },
      ),
    );
    if (run !== 'blastp-no-hits') expect(computed.length).toBeGreaterThan(0);
  });
});

const long = 'ACDEFGHIKL'.repeat(13);
const three: Hit = hit(
  'sp|P1.2|x some protein',
  alignment(long, {
    score: 52.34,
    eValue: 2e-12,
    identities: 129,
    positives: 100,
    gaps: 1,
  }),
  alignment('MK', { score: 20 }),
  alignment('WY', { score: 10 }),
);
const single = hit('lone', alignment('MKV'));
const main = query('main', 1000, three, single);

function Select() {
  const { selectHit } = useBlastSelection();
  return (
    <>
      <button type="button" onClick={() => selectHit(0)}>
        first
      </button>
      <button type="button" onClick={() => selectHit(1)}>
        second
      </button>
    </>
  );
}

async function renderView(select: 'first' | 'second' | null = 'first', lineLength?: number, shown = main) {
  const services = fakeServices(shown);
  const view = await renderLoaded(
    <>
      <Select />
      <SingleAlignment lineLength={lineLength} />
    </>,
    services,
  );
  if (select) await userEvent.click(button(select));
  return { ...view, services };
}

const button = (name: string) => screen.getByRole('button', { name });
const blocks = () => [...document.querySelectorAll('pre')];
const rows = (block: Element) => block.textContent!.split('\n');
const stats = () => document.querySelector('.blaster-alignment-stats')!.textContent;

describe('SingleAlignment', () => {
  it('renders nothing without a report', async () => {
    const { container } = await renderLoaded(<SingleAlignment />, fakeServices(), null);
    expect(container).toBeEmptyDOMElement();
  });

  it('asks for a selection', async () => {
    await renderView(null);
    expect(screen.getByText('Select an alignment to show it here')).toBeInTheDocument();
    expect(blocks()).toEqual([]);
  });

  it('accepts a class name', async () => {
    await renderLoaded(<SingleAlignment className="mine" />, fakeServices(main));
    expect(document.querySelector('.blaster-alignment')).toHaveClass('mine');
  });

  it('is a region named after the hit, with a heading and the HSP statistics', async () => {
    await renderView();
    expect(
      screen.getByRole('region', { name: 'Alignment of sp|P1.2|x some protein' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading')).toHaveTextContent('sp|P1.2|x some protein');
    expect(stats()).toBe(
      'Score 52.3, E value 2.0e-12, Identities 129/130 (99%), Positives 100/130 (77%), Gaps 1/130 (1%)',
    );
  });

  it('never shows 100% identities for an imperfect match', async () => {
    const value = alignment('A'.repeat(260), { identities: 259 });
    await renderView('first', 60, query('q', 1000, hit('near', value)));
    expect(stats()).toContain('Identities 259/260 (99%)');
  });

  it('never shows 100% positives for an alignment with any other column', async () => {
    const value = alignment('A'.repeat(1000), { positives: 999 });
    await renderView('first', 60, query('q', 2000, hit('near', value)));
    expect(stats()).toContain('Positives 999/1000 (99%)');
  });

  it('renders blocks of 60 with labelled, numbered rows', async () => {
    await renderView();
    expect(blocks()).toHaveLength(3);
    expect(rows(blocks()[0]!)).toEqual([
      `Query     1 ${long.slice(0, 60)} 60`,
      `            ${long.slice(0, 60)}`,
      `Subject   1 ${long.slice(0, 60)} 60`,
    ]);
    expect(rows(blocks()[2]!)[0]).toBe(`Query   121 ${long.slice(120)} 130`);
  });

  it.each([
    [10, 10],
    [100, 100],
    [9, 60],
    [10.5, 60],
    [0, 60],
    [Number.NaN, 60],
  ])('with lineLength %s shows %s residues per line', async (lineLength, width) => {
    await renderView('first', lineLength);
    expect(blocks()).toHaveLength(Math.ceil(long.length / width));
  });

  it('leaves coordinates off a row of gaps only', async () => {
    const value = alignment('ACDEFGHIKLMNPQRSTVWY', {
      subjectSeq: `${'-'.repeat(10)}MNPQRSTVWY`,
      subjectStart: 1,
      subjectEnd: 10,
    });
    await renderView('first', 10, query('q', 100, hit('gappy', value)));
    expect(rows(blocks()[0]!)[2]).toBe(`Subject    ${'-'.repeat(10)}`);
    expect(rows(blocks()[1]!)[2]).toBe('Subject  1 MNPQRSTVWY 10');
  });

  it('colours each residue, but not gaps, unknown characters or the midline', async () => {
    const value = alignment('AR-X*', { midline: 'AR  +' });
    await renderView('first', 60, query('q', 100, hit('colours', value)));
    const spans = [...blocks()[0]!.querySelectorAll('span')];
    expect(spans.map((span) => span.textContent)).toEqual([...'ARX*ARX*']);
    expect(spans[0]).toHaveStyle({ backgroundColor: residueColor('A'), color: '#000000' });
    expect(spans[1]).toHaveStyle({ backgroundColor: residueColor('R'), color: '#FFFFFF' });
    expect(spans[2]!.getAttribute('style')).toBeNull();
    expect(spans[3]!.getAttribute('style')).toBeNull();
    // The midline is a single text node.
    const midline = [...blocks()[0]!.childNodes].filter((node) =>
      node.textContent!.includes('AR  +'),
    );
    expect(midline).toHaveLength(1);
    expect(midline[0]!.nodeType).toBe(Node.TEXT_NODE);
  });

  it('pages between HSPs', async () => {
    await renderView();
    const position = screen.getByText('HSP 1 of 3');
    expect(position).toHaveAttribute('aria-live', 'polite');
    expect(button('Previous HSP')).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(button('Next HSP'));
    expect(position).toHaveTextContent('HSP 2 of 3');
    expect(stats()).toMatch(/^Score 20,/);
    expect(rows(blocks()[0]!)[0]).toBe('Query   1 MK 2');
    expect(button('Previous HSP')).not.toHaveAttribute('aria-disabled');
    await userEvent.click(button('Next HSP'));
    expect(position).toHaveTextContent('HSP 3 of 3');
    expect(button('Next HSP')).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(button('Previous HSP'));
    expect(position).toHaveTextContent('HSP 2 of 3');
  });

  it.each([
    ['Next HSP', 'HSP 3 of 3'],
    ['Previous HSP', 'HSP 1 of 3'],
  ])('keeps focus on %s at the end, where it does nothing', async (name, end) => {
    await renderView();
    await userEvent.click(button('Next HSP'));
    expect(screen.getByText('HSP 2 of 3')).toBeInTheDocument();
    act(() => button(name).focus());
    await userEvent.keyboard('{Enter}');
    expect(screen.getByText(end)).toBeInTheDocument();
    expect(button(name)).toHaveFocus();
    expect(button(name)).toHaveAttribute('aria-disabled', 'true');
    await userEvent.keyboard('{Enter} ');
    expect(screen.getByText(end)).toBeInTheDocument();
    expect(button(name)).toHaveFocus();
  });

  it('has no paging for a hit with one HSP', async () => {
    await renderView('second');
    expect(screen.queryByRole('button', { name: /HSP/ })).toBeNull();
    expect(screen.queryByText(/HSP \d/)).toBeNull();
  });

  it.each([
    ['PNG', 'png'],
    ['JPEG', 'jpeg'],
  ])('exports the alignment alone as %s', async (label, format) => {
    const { services } = await renderView();
    await userEvent.click(button(label));
    expect(services.exportView).toHaveBeenCalledExactlyOnceWith(expect.any(HTMLElement), {
      name: 'sp_P1.2_x-alignment',
      format,
    });
    const target = services.exportView.mock.calls[0]![0];
    expect(target).toHaveClass('blaster-alignment-content');
    expect([...target.children].map((child) => child.tagName)).toEqual(['H3', 'P', 'PRE', 'PRE', 'PRE']);
    expect(target.querySelector('button')).toBeNull();
  });

  it('shows an export error', async () => {
    const { services } = await renderView();
    services.exportView.mockRejectedValue(new ExportError('Could not export the view'));
    await userEvent.click(button('PNG'));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not export the view');
  });

  it('names a hit without description by its id, and renders strings as text', async () => {
    const value = { ...hit('', alignment('<b>')), id: '<i>' };
    await renderView('first', 60, query('q', 100, value));
    expect(screen.getByRole('heading')).toHaveTextContent('<i>');
    expect(document.querySelector('b, i')).toBeNull();
  });

  it('calls a hit with neither description nor id "hit"', async () => {
    const value = { ...hit('', alignment('MK')), id: '' };
    const { services } = await renderView('first', 60, query('q', 100, value));
    expect(screen.getByRole('region', { name: 'Alignment of hit' })).toBeInTheDocument();
    expect(screen.getByRole('heading')).toHaveTextContent('hit');
    await userEvent.click(button('PNG'));
    expect(services.exportView.mock.calls[0]![1].name).toBe('hit-alignment');
  });

  it('caps the file name stem at 80 characters', async () => {
    const value = hit(`a|${'b'.repeat(200)} rest`, alignment('MK'));
    const { services } = await renderView('first', 60, query('q', 100, value));
    await userEvent.click(button('PNG'));
    expect(services.exportView.mock.calls[0]![1].name).toBe(`a_${'b'.repeat(78)}-alignment`);
  });

  it.each([null, 'first', 'second'] as const)(
    'has no accessibility violations with %s selected',
    async (select) => {
      const { container } = await renderView(select);
      // jsdom has no canvas; residue contrast is checked in core/domain/residues.test.ts.
      const results = await axe(container, { rules: { 'color-contrast': { enabled: false } } });
      expect(results.violations).toEqual([]);
    },
  );
});
