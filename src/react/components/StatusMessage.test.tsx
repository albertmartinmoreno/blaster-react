import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BlastParseError } from '../../core/index';
import { BlastProvider } from '../composition/BlastProvider';
import { StatusMessage } from './StatusMessage';
import { fakeServices, query, renderLoaded } from './testSupport';

describe('StatusMessage', () => {
  it('asks for a result when idle', async () => {
    await renderLoaded(<StatusMessage />, fakeServices(), null);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Load a BLAST text or XML result to see alignments',
    );
  });

  it('shows that it is loading', async () => {
    const file = new File([], 'report.txt');
    file.text = () => new Promise<string>(() => {});
    render(
      <BlastProvider source={file} services={fakeServices()}>
        <StatusMessage />
      </BlastProvider>,
    );
    await act(async () => {});
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
  });

  it('alerts with the message of the error', async () => {
    const services = fakeServices();
    services.loadReport = vi.fn(() => {
      throw new BlastParseError('The report is truncated', 'text');
    });
    await renderLoaded(<StatusMessage />, services);
    expect(screen.getByRole('alert')).toHaveTextContent('The report is truncated');
  });

  it('renders nothing once ready', async () => {
    const { container } = await renderLoaded(<StatusMessage />, fakeServices(query('q', 10)));
    expect(container).toBeEmptyDOMElement();
  });
});
