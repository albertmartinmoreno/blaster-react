import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ExportError } from '../../core/index';
import { ExportButtons } from './ExportButtons';

describe('ExportButtons', () => {
  it('offers one button per format in a named group', async () => {
    const onExport = vi.fn();
    render(<ExportButtons formats={['png', 'jpeg', 'csv']} onExport={onExport} />);
    expect(screen.getByRole('group', { name: 'Export' })).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'PNG',
      'JPEG',
      'CSV',
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'CSV' }));
    expect(onExport).toHaveBeenCalledExactlyOnceWith('csv');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('disables every button', () => {
    render(<ExportButtons formats={['png', 'csv']} onExport={() => {}} disabled />);
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
  });

  it.each([new ExportError('No canvas'), 'No canvas'])('shows the error %s', (error) => {
    render(<ExportButtons formats={['png']} onExport={() => {}} error={error} />);
    expect(screen.getByRole('alert')).toHaveTextContent('No canvas');
  });
});
