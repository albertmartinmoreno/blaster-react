import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import golden from '../../../fixtures/golden/blastp-basic.text.json';
import report from '../../../fixtures/generated/blastp-basic.txt?raw';
import {
  ExportError,
  formatEValue,
  formatScore,
  formatTotalScore,
  summarizeHit,
  type Query,
} from '../../core/index';
import { createBlastServices } from '../composition/createBlastServices';
import { useBlastSelection } from '../hooks/useBlastSelection';
import { AlignmentsTable } from './AlignmentsTable';
import { QuerySelector } from './QuerySelector';
import { fakeServices, hit, hsp, query, renderLoaded } from './testSupport';

vi.mock('../../core/index', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../core/index')>();
  return { ...actual, summarizeHit: vi.fn(actual.summarizeHit) };
});

const HEADERS = [
  'Description',
  'Max score',
  'Total score',
  'Query cover',
  'E value',
  'Identities',
];

/** File order, and a different order under every column. */
const main = query(
  'main',
  1000,
  hit('charlie', hsp(1, 500, { score: 90, eValue: 1e-5 })),
  hit('Alpha', hsp(1, 90, { score: 100, eValue: 0.5 })),
  hit('bravo', hsp(1, 1000, { score: 9, eValue: 1e-30 }), hsp(1, 10, { score: 8, eValue: 1 })),
);
const FILE_ORDER = ['charlie', 'Alpha', 'bravo'];

function HitIndex() {
  return <p data-testid="hit-index">{String(useBlastSelection().hitIndex)}</p>;
}

async function renderTable(...queries: Query[]) {
  const services = fakeServices(...(queries.length ? queries : [main]));
  const view = await renderLoaded(
    <>
      <QuerySelector />
      <AlignmentsTable />
      <HitIndex />
    </>,
    services,
  );
  return { ...view, services };
}

const bodyRows = () => [...document.querySelectorAll<HTMLTableRowElement>('tbody tr')];
const cells = () => bodyRows().map((row) => [...row.cells].map((cell) => cell.textContent!));
const descriptions = () => cells().map((row) => row[0]);
const headers = () => screen.getAllByRole('columnheader');
const sortStates = () => headers().map((header) => header.getAttribute('aria-sort'));
const sortBy = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const button = (name: string) => screen.getByRole('button', { name });
const selected = () => bodyRows().map((row) => row.getAttribute('aria-selected'));
const hitIndex = () => screen.getByTestId('hit-index').textContent;

describe('AlignmentsTable', () => {
  it('renders nothing without a report', async () => {
    const { container } = await renderLoaded(<AlignmentsTable />, fakeServices(), null);
    expect(container).toBeEmptyDOMElement();
  });

  it('accepts a class name', async () => {
    const { container } = await renderLoaded(
      <AlignmentsTable className="mine" />,
      fakeServices(main),
    );
    expect(container.firstElementChild).toHaveClass('blaster-table', 'mine');
  });

  it('has its columns in order, each with a button', async () => {
    await renderTable();
    expect(headers().map((header) => header.textContent)).toEqual(HEADERS);
    for (const header of headers()) {
      expect(header).toHaveAttribute('scope', 'col');
      expect(within(header).getByRole('button')).toHaveTextContent(header.textContent!);
    }
  });

  it('suffixes query cover and identities with %', async () => {
    await renderTable();
    expect(cells()[0]).toEqual(['charlie', '90', '90.0', '50%', '1.0e-5', '100%']);
  });

  it('shows the golden rows of a BLASTP report', async () => {
    await renderLoaded(<AlignmentsTable />, createBlastServices(), report);
    const rows = golden.queries[0]!.rows;
    const number = (text: string) => Number(text.replace('%', ''));
    const comparable = ([description, max, total, cover, eValue, identities]: string[]) => [
      description,
      formatScore(number(max!)),
      formatTotalScore(number(total!)),
      number(cover!),
      formatEValue(number(eValue!)),
      number(identities!),
    ];
    expect(cells().map(comparable)).toEqual(
      rows.map((row) => comparable(Object.values(row))),
    );
    expect(cells().every((row) => row[3]!.endsWith('%') && row[5]!.endsWith('%'))).toBe(true);
  });

  it('keeps file order until a header is clicked', async () => {
    await renderTable();
    expect(descriptions()).toEqual(FILE_ORDER);
    expect(sortStates()).toEqual([null, null, null, null, null, null]);
  });

  it.each([
    ['Description', ['Alpha', 'bravo', 'charlie']],
    ['Max score', ['bravo', 'charlie', 'Alpha']],
    ['Total score', ['bravo', 'charlie', 'Alpha']],
    ['Query cover', ['Alpha', 'charlie', 'bravo']],
    ['E value', ['bravo', 'charlie', 'Alpha']],
  ])('sorts by %s, ascending then descending', async (column, ascending) => {
    await renderTable();
    const state = (direction: string) =>
      HEADERS.map((name) => (name === column ? direction : null));

    await sortBy(column);
    expect(descriptions()).toEqual(ascending);
    expect(sortStates()).toEqual(state('ascending'));

    await sortBy(column);
    expect(descriptions()).toEqual([...ascending].reverse());
    expect(sortStates()).toEqual(state('descending'));

    await sortBy(column);
    expect(sortStates()).toEqual(state('ascending'));
  });

  it('sorts by identities', async () => {
    const withIdentity = (name: string, identities: number) =>
      hit(name, { ...hsp(1, 10), identities, alignLength: 100 });
    await renderTable(
      query('q', 100, withIdentity('ten', 10), withIdentity('nine', 9), withIdentity('full', 100)),
    );
    await sortBy('Identities');
    expect(descriptions()).toEqual(['nine', 'ten', 'full']);
  });

  it('starts ascending on a different column', async () => {
    await renderTable();
    await sortBy('Max score');
    await sortBy('Max score');
    await sortBy('E value');
    expect(sortStates()).toEqual([null, null, null, null, 'ascending', null]);
    expect(descriptions()).toEqual(['bravo', 'charlie', 'Alpha']);
  });

  it('keeps ties in file order both ways', async () => {
    await renderTable(query('q', 100, hit('b', hsp(1, 10)), hit('a', hsp(1, 10))));
    await sortBy('Max score');
    expect(descriptions()).toEqual(['b', 'a']);
    await sortBy('Max score');
    expect(descriptions()).toEqual(['b', 'a']);
  });

  it('forgets the sort when the query changes, even on the way back', async () => {
    await renderTable(main, query('other', 100, hit('z', hsp(1, 5)), hit('a', hsp(1, 50))));
    await sortBy('Description');
    await userEvent.selectOptions(screen.getByRole('combobox'), 'other');
    expect(descriptions()).toEqual(['z', 'a']);
    expect(sortStates()).toEqual([null, null, null, null, null, null]);
    await userEvent.selectOptions(screen.getByRole('combobox'), 'main');
    expect(descriptions()).toEqual(FILE_ORDER);
  });

  it('marks the description button of the selected row as current', async () => {
    await renderTable();
    const current = () => bodyRows().map((row) => row.querySelector('button[aria-current]'));
    expect(current()).toEqual([null, null, null]);
    await userEvent.click(button('Alpha'));
    expect(button('Alpha')).toHaveAttribute('aria-current', 'true');
    expect(current()).toEqual([null, button('Alpha'), null]);
    expect(selected()).toEqual([null, 'true', null]);
  });

  it('sorts descriptions without regard to case', async () => {
    // Code-unit order would be Bravo, Charlie, alpha.
    await renderTable(
      query('q', 100, hit('Bravo', hsp(1, 10)), hit('alpha', hsp(1, 10)), hit('Charlie', hsp(1, 10))),
    );
    await sortBy('Description');
    expect(descriptions()).toEqual(['alpha', 'Bravo', 'Charlie']);
  });

  it('selects a hit by its original index, after sorting', async () => {
    await renderTable();
    expect(selected()).toEqual([null, null, null]);
    await sortBy('Description');
    await userEvent.click(button('charlie'));
    expect(hitIndex()).toBe('0');
    expect(selected()).toEqual([null, null, 'true']);

    act(() => button('bravo').focus());
    await userEvent.keyboard('{Enter}');
    expect(hitIndex()).toBe('2');
    expect(selected()).toEqual([null, 'true', null]);

    await sortBy('Description');
    expect(selected()).toEqual([null, 'true', null]);
  });

  it('tells apart two hits that share an id', async () => {
    await renderTable(
      query('q', 100, hit('same', hsp(1, 10, { score: 50 })), hit('same', hsp(1, 10))),
    );
    await sortBy('Max score');
    await sortBy('Max score');
    await userEvent.click(within(bodyRows()[0]!).getByRole('button'));
    expect(hitIndex()).toBe('1');
    expect(selected()).toEqual(['true', null]);
  });

  it('does not summarise the hits again when selecting or sorting', async () => {
    await renderTable();
    vi.mocked(summarizeHit).mockClear();
    await userEvent.click(button('Alpha'));
    await sortBy('E value');
    expect(summarizeHit).not.toHaveBeenCalled();
  });

  it('renders a long description in full, with a title', async () => {
    const long = `${'long words '.repeat(27)}end`;
    expect(long).toHaveLength(300);
    await renderTable(query('q', 100, hit(long, hsp(1, 10))));
    expect(button(long)).toHaveTextContent(long);
    expect(button(long)).toHaveAttribute('title', long);
  });

  it('names a hit without description by its id', async () => {
    await renderTable(query('q', 100, { ...hit('', hsp(1, 10)), id: 'sp|1' }));
    expect(button('sp|1')).toBeInTheDocument();
  });

  it('renders report strings as text', async () => {
    await renderTable(query('q', 100, hit('<b>bold</b>', hsp(1, 10))));
    expect(button('<b>bold</b>')).toBeInTheDocument();
    expect(document.querySelector('b')).toBeNull();
  });

  it('exports the hit table as CSV', async () => {
    const { services } = await renderTable();
    await userEvent.click(button('CSV'));
    expect(services.exportTableCsv).toHaveBeenCalledExactlyOnceWith(main);
    expect(services.exportView).not.toHaveBeenCalled();
  });

  it.each([
    ['PNG', 'png'],
    ['JPEG', 'jpeg'],
  ])('exports the table alone as %s', async (label, format) => {
    const { services } = await renderTable();
    await userEvent.click(button(label));
    expect(services.exportView).toHaveBeenCalledExactlyOnceWith(expect.any(HTMLElement), {
      name: 'alignments-table',
      format,
    });
    const target = services.exportView.mock.calls[0]![0];
    expect(target).toHaveClass('blaster-table-content');
    expect([...target.children].map((child) => child.tagName)).toEqual(['TABLE']);
    expect(within(target).queryAllByRole('button', { name: /^(CSV|PNG|JPEG)$/ })).toEqual([]);
  });

  it('shows an export error', async () => {
    const { services } = await renderTable();
    services.exportTableCsv.mockRejectedValue(new ExportError('Could not export the table'));
    await userEvent.click(button('CSV'));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not export the table');
  });

  it('says that there are no hits and disables export', async () => {
    await renderTable(query('empty', 100));
    expect(screen.getByText('No hits found')).toBeInTheDocument();
    expect(bodyRows()).toEqual([]);
    for (const name of ['CSV', 'PNG', 'JPEG']) expect(button(name)).toBeDisabled();
  });

  it.each([
    ['hits', main],
    ['no hits', query('empty', 100)],
  ])('has no accessibility violations with %s', async (_, shown) => {
    const { container } = await renderTable(shown, query('other', 100));
    if (shown.hits.length) {
      await userEvent.click(button('Alpha'));
      await sortBy('E value');
    }
    // jsdom has no canvas; contrast is checked in the browser tests.
    const results = await axe(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations).toEqual([]);
  });
});
