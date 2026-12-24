import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { read } from '../../core/parsers/testSupport';
import { textParser, UnsupportedFormatError } from '../../core/index';
import { BlastViewer } from './BlastViewer';

const source = read('generated/blastp-two-queries.xml');
const { queries } = textParser.parse(read('generated/blastp-two-queries.txt'));

const viewNames = ['Alignments', 'Hits', 'Alignment'];
const headings = () => screen.queryAllByRole('heading', { level: 2 }).map((h) => h.textContent);
const table = () => screen.getByRole('table');
const firstHit = () =>
  within(within(table()).getAllByRole('rowgroup')[1]!).getAllByRole('button')[0]!;
const alignment = () => screen.queryByRole('region', { name: /^Alignment of / });

async function mount(element: React.ReactElement) {
  const view = render(element);
  await act(async () => {});
  return view;
}

describe('BlastViewer', () => {
  it('shows a report, the selected alignment, and clears it on another query', async () => {
    const user = userEvent.setup();
    const onHitSelect = vi.fn();
    const { container } = await mount(<BlastViewer source={source} onHitSelect={onHitSelect} />);

    expect(screen.queryByRole('status')).toBeNull();
    expect(headings()).toEqual(viewNames);
    expect(container.querySelectorAll('g[data-hit-index]').length).toBeGreaterThan(0);
    expect(table()).toBeInTheDocument();
    expect(screen.getByText('Select an alignment to show it here')).toBeInTheDocument();

    await user.click(firstHit());

    expect(alignment()).toBeInTheDocument();
    expect(onHitSelect).toHaveBeenCalledOnce();
    expect(onHitSelect.mock.calls[0]![0].hsps.length).toBeGreaterThan(0);
    expect(onHitSelect.mock.calls[0]![1].length).toBe(queries[0]!.length);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Query' }), '1');

    expect(alignment()).toBeNull();
    expect(screen.getByText('Select an alignment to show it here')).toBeInTheDocument();
  });

  it('shows an alert and no views for an invalid source, then recovers', async () => {
    const onError = vi.fn();
    const { rerender } = await mount(<BlastViewer source="not a report" onError={onError} />);

    expect(onError).toHaveBeenCalledExactlyOnceWith(expect.any(UnsupportedFormatError));
    expect(screen.getByRole('alert')).toHaveTextContent(onError.mock.calls[0]![0].message);
    expect(headings()).toEqual([]);
    expect(screen.queryByRole('table')).toBeNull();

    rerender(<BlastViewer source={source} onError={onError} />);
    await act(async () => {});

    expect(screen.queryByRole('alert')).toBeNull();
    expect(headings()).toEqual(viewNames);
  });

  it('merges the class name and forces a theme only when asked to', async () => {
    const { container, rerender } = await mount(<BlastViewer source={null} className="mine" />);
    const root = container.firstElementChild!;

    expect(root).toHaveClass('blaster-root', 'mine');
    expect(root).not.toHaveAttribute('data-theme');

    rerender(<BlastViewer source={null} theme="dark" />);

    expect(root).toHaveAttribute('data-theme', 'dark');
    expect(root.getAttribute('class')).toBe('blaster-root');
  });
});
