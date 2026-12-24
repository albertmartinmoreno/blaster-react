import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import {
  BUCKET_COLORS,
  BUCKET_LABELS,
  ExportError,
  summarizeHit,
  type Query,
  type Range,
} from '../../core/index';
import { useBlastSelection } from '../hooks/useBlastSelection';
import { AlignmentsGraphic } from './AlignmentsGraphic';
import { QuerySelector } from './QuerySelector';
import { fakeServices, hit, hsp, query, renderLoaded } from './testSupport';

/** A row reads the end of each of its ranges when it renders, so the reads count row renders. */
const rangeReads = vi.hoisted(() => ({ count: 0 }));

vi.mock('../../core/index', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../core/index')>();
  return {
    ...actual,
    summarizeHit: vi.fn(actual.summarizeHit),
    mergeOverlappingRanges: (ranges: readonly Range[]) =>
      actual.mergeOverlappingRanges(ranges).map(({ start, end }) => ({
        start,
        get end() {
          rangeReads.count += 1;
          return end;
        },
      })),
  };
});

const HINT =
  'Hover or focus a row to see its description and scores; select it to show the alignment';

/** Score bucket 5 and E value bucket 2 for the first hit, 2 and 5 for the second. */
const alpha = hit(
  'alpha protein',
  hsp(101, 300, { score: 250.04, eValue: 5 }),
  hsp(250, 400, { score: 30, eValue: 7 }),
  hsp(801, 1000, { score: 20, eValue: 9 }),
);
const beta = hit('<b>beta</b>', hsp(600, 501, { score: 45, eValue: 2e-40 }));
const ALPHA_NAME = 'alpha protein. Score 250, E value 5';
const BETA_NAME = '<b>beta</b>. Score 45, E value 2.0e-40';

const main = query('main', 1000, alpha, beta);

function HitIndex() {
  return <p data-testid="hit-index">{String(useBlastSelection().hitIndex)}</p>;
}

async function renderGraphic(...queries: Query[]) {
  const services = fakeServices(...(queries.length ? queries : [main]));
  const view = await renderLoaded(
    <>
      <QuerySelector />
      <AlignmentsGraphic />
      <HitIndex />
    </>,
    services,
  );
  return { ...view, services };
}

const rows = () => [...document.querySelectorAll<SVGGElement>('g[data-hit-index]')];
const rects = (row: Element) => [...row.querySelectorAll('rect')];
const attribute = (element: Element, name: string) => Number(element.getAttribute(name));
const fills = () => rows().map((row) => rects(row)[0]!.getAttribute('fill'));
const legend = () => document.querySelector('[data-legend]')!;
const legendLabels = () => [...legend().querySelectorAll('text')].map((text) => text.textContent);
const legendFills = () => rects(legend()).map((rect) => rect.getAttribute('fill'));
/** The grayscale fills, which the theme can set: what each rectangle's style asks for. */
const shadesOf = (elements: Element[]) => elements.map((e) => (e as SVGElement).style.fill);
const legendShades = () => shadesOf(rects(legend()));
const shades = () => shadesOf(rows().map((row) => rects(row)[0]!));
const statusLine = () => document.querySelector('.blaster-graphic-detail')!;
const button = (name: string) => screen.getByRole('button', { name });
const hitIndex = () => screen.getByTestId('hit-index').textContent;

describe('AlignmentsGraphic', () => {
  it('renders nothing without a report', async () => {
    const { container } = await renderLoaded(<AlignmentsGraphic />, fakeServices(), null);
    expect(container).toBeEmptyDOMElement();
  });

  it('accepts a class name', async () => {
    const { container } = await renderLoaded(
      <AlignmentsGraphic className="mine" />,
      fakeServices(main),
    );
    expect(container.firstElementChild).toHaveClass('blaster-graphic', 'mine');
  });

  it('draws a row per hit and a rect per merged range, to scale', async () => {
    await renderGraphic();
    expect(rows().map((row) => row.dataset.hitIndex)).toEqual(['0', '1']);
    const geometry = rows().map((row) =>
      rects(row).map((rect) => [attribute(rect, 'x'), attribute(rect, 'width')]),
    );
    expect(geometry).toEqual([
      [
        [100, 300],
        [800, 200],
      ],
      [[500, 100]],
    ]);
    expect(document.querySelector('svg')).toHaveAttribute(
      'viewBox',
      expect.stringMatching(/^-10 0 1020 \d+$/),
    );
  });

  it('keeps a tiny range visible and inside the plot', async () => {
    await renderGraphic(
      query('long', 50000, hit('start', hsp(1, 10)), hit('end', hsp(49991, 50000))),
    );
    for (const row of rows()) {
      const [rect] = rects(row);
      expect(attribute(rect!, 'width')).toBeGreaterThanOrEqual(2);
      expect(attribute(rect!, 'x') + attribute(rect!, 'width')).toBeLessThanOrEqual(1000);
    }
  });

  it('writes coordinates with two decimals at most', async () => {
    const { container } = await renderGraphic(query('thirds', 3, hit('middle', hsp(2, 2))));
    const numbers = [...container.querySelectorAll('svg rect, svg text')].flatMap((element) =>
      ['x', 'width'].map((name) => element.getAttribute(name)).filter((value) => value !== null),
    );
    expect(numbers).toContain('333.33');
    for (const value of numbers) expect(value).toMatch(/^-?\d+(\.\d{1,2})?$/);
  });

  it('colours by score or E value, in colour or grayscale', async () => {
    await renderGraphic();
    const { color, grayscale } = BUCKET_COLORS;
    const colorBy = () => screen.getByRole('button', { name: /^Color by/ });
    const palette = () => screen.getByRole('button', { name: /^Palette/ });

    expect(colorBy()).toHaveTextContent('Color by: Score');
    expect(colorBy()).toHaveAttribute('aria-pressed', 'false');
    expect(palette()).toHaveTextContent('Palette: Color');
    expect(palette()).toHaveAttribute('aria-pressed', 'false');
    expect(legendLabels()).toEqual(BUCKET_LABELS.score);
    expect(legendFills()).toEqual(color);
    expect(fills()).toEqual([color[4], color[1]]);

    await userEvent.click(colorBy());
    expect(colorBy()).toHaveTextContent('Color by: E value');
    expect(colorBy()).toHaveAttribute('aria-pressed', 'true');
    expect(legendLabels()).toEqual(BUCKET_LABELS.evalue);
    expect(fills()).toEqual([color[1], color[4]]);

    await userEvent.click(palette());
    expect(palette()).toHaveTextContent('Palette: Grayscale');
    expect(palette()).toHaveAttribute('aria-pressed', 'true');
    // The shade of a bucket is the consumer's, else the theme's, else the one of the light theme.
    const gray = grayscale.map(
      (hex, i) => `var(--blaster-gray-${i + 1}, var(--_blaster-gray-${i + 1}, ${hex}))`,
    );
    expect(legendShades()).toEqual(gray);
    expect(shades()).toEqual([gray[1], gray[4]]);
    expect(shadesOf([document.querySelector('[data-query-bar]')!])).toEqual([gray[4]]);
  });

  it.each([
    [1000, ['1', '200', '400', '600', '800', '1000']],
    [3, ['1', '2', '3']],
    [1, ['1']],
  ])('marks a scale from 1 to a query length of %i', async (length, ticks) => {
    await renderGraphic(query('q', length));
    const scale = document.querySelector('[data-scale]')!;
    expect([...scale.querySelectorAll('text')].map((text) => text.textContent)).toEqual(ticks);
  });

  it('names each row after its hit and lets the keyboard reach it', async () => {
    await renderGraphic();
    expect(button(ALPHA_NAME)).toBe(rows()[0]);
    expect(button(BETA_NAME)).toBe(rows()[1]);
    for (const row of rows()) expect(row).toHaveAttribute('tabindex', '0');
    expect(document.querySelector('b')).toBeNull();
  });

  it('selects a hit by click, Enter and Space', async () => {
    const user = userEvent.setup();
    await renderGraphic();
    const current = () => rows().map((row) => row.getAttribute('aria-current'));
    const outlines = () => rows().map((row) => row.querySelector('path')!.getAttribute('stroke'));
    expect(current()).toEqual([null, null]);

    await user.click(button(BETA_NAME));
    expect(hitIndex()).toBe('1');
    expect(current()).toEqual([null, 'true']);
    expect(outlines()).toEqual(['none', 'currentColor']);

    act(() => button(ALPHA_NAME).focus());
    await user.keyboard('{Enter}');
    expect(hitIndex()).toBe('0');
    expect(current()).toEqual(['true', null]);

    act(() => button(BETA_NAME).focus());
    await user.keyboard(' ');
    expect(hitIndex()).toBe('1');
  });

  it('keeps Space from scrolling the page and leaves other keys alone', async () => {
    await renderGraphic();
    const row = button(ALPHA_NAME);
    expect(fireEvent.keyDown(row, { key: 'a' })).toBe(true);
    expect(hitIndex()).toBe('null');
    expect(fireEvent.keyDown(row, { key: ' ' })).toBe(false);
    expect(hitIndex()).toBe('0');
  });

  it('describes the row under the pointer, else the focused one', async () => {
    const user = userEvent.setup();
    await renderGraphic();
    expect(statusLine()).toHaveTextContent(HINT);

    act(() => button(ALPHA_NAME).focus());
    expect(statusLine()).toHaveTextContent(ALPHA_NAME);
    await user.hover(button(BETA_NAME));
    expect(statusLine()).toHaveTextContent(BETA_NAME);
    await user.unhover(button(BETA_NAME));
    expect(statusLine()).toHaveTextContent(ALPHA_NAME);
    act(() => button(ALPHA_NAME).blur());
    expect(statusLine()).toHaveTextContent(HINT);
  });

  it('neither recomputes nor re-renders the rows when one is hovered or focused', async () => {
    const user = userEvent.setup();
    await renderGraphic();
    vi.mocked(summarizeHit).mockClear();
    rangeReads.count = 0;

    await user.hover(button(BETA_NAME));
    act(() => button(ALPHA_NAME).focus());
    await user.unhover(button(BETA_NAME));
    expect(statusLine()).toHaveTextContent(ALPHA_NAME);
    expect(summarizeHit).not.toHaveBeenCalled();
    expect(rangeReads.count).toBe(0);

    // Selecting re-renders only the row concerned, which has a single range.
    fireEvent.click(button(BETA_NAME));
    expect(summarizeHit).not.toHaveBeenCalled();
    expect(rangeReads.count).toBe(1);
  });

  it('forgets a row of the previous query', async () => {
    await renderGraphic(main, query('other', 100, hit('gamma', hsp(1, 50))));
    fireEvent.mouseOver(button(ALPHA_NAME));
    await userEvent.selectOptions(screen.getByRole('combobox'), 'other');
    expect(statusLine()).toHaveTextContent(HINT);
  });

  it('says that there are no hits and disables export', async () => {
    await renderGraphic(query('empty', 100));
    expect(screen.getByText('No hits found')).toBeInTheDocument();
    expect(rows()).toEqual([]);
    expect(button('PNG')).toBeDisabled();
    expect(button('JPEG')).toBeDisabled();
  });

  it.each([
    ['PNG', 'png'],
    ['JPEG', 'jpeg'],
  ])('exports the drawing alone as %s', async (label, format) => {
    const { services } = await renderGraphic();
    expect(screen.queryByRole('button', { name: 'CSV' })).not.toBeInTheDocument();
    await userEvent.click(button(label));
    expect(services.exportView).toHaveBeenCalledExactlyOnceWith(expect.any(HTMLElement), {
      name: 'alignments',
      format,
    });
    const target = services.exportView.mock.calls[0]![0];
    expect(target).toHaveClass('blaster-graphic-content');
    expect(target.querySelector('[data-legend]')).not.toBeNull();
    expect(target.querySelector('[data-query-bar]')).not.toBeNull();
    expect(target.querySelector('[data-scale]')).not.toBeNull();
    expect(target.querySelectorAll('g[data-hit-index]')).toHaveLength(2);
    expect(within(target).queryAllByText(/^(PNG|JPEG|Color by.*|Palette.*)$/)).toEqual([]);
  });

  it('disables export while one is running', async () => {
    const { services } = await renderGraphic();
    let finish!: () => void;
    services.exportView.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    await userEvent.click(button('PNG'));
    expect(button('PNG')).toBeDisabled();
    expect(button('JPEG')).toBeDisabled();
    await act(async () => finish());
    expect(button('PNG')).toBeEnabled();
  });

  it('shows an export error next to the buttons', async () => {
    const { services } = await renderGraphic();
    services.exportView.mockRejectedValue(new ExportError('Could not render the image'));
    await userEvent.click(button('PNG'));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not render the image');
    expect(alert.parentElement).toContainElement(screen.getByRole('group', { name: 'Export' }));
  });

  it.each([
    ['hits', main],
    ['no hits', query('empty', 100)],
  ])('has no accessibility violations with %s', async (_, shown) => {
    const { container } = await renderGraphic(shown, query('other', 100));
    // jsdom has no canvas; contrast is checked in the browser tests.
    const results = await axe(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations).toEqual([]);
  });
});
