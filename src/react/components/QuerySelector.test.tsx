import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { useBlastSelection } from '../hooks/useBlastSelection';
import { QuerySelector } from './QuerySelector';
import { fakeServices, query, renderLoaded } from './testSupport';

function Selected() {
  return <p data-testid="selected">{useBlastSelection().query?.description}</p>;
}

describe('QuerySelector', () => {
  it('renders nothing without a report', async () => {
    const { container } = await renderLoaded(<QuerySelector />, fakeServices(), null);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing for one query', async () => {
    const { container } = await renderLoaded(<QuerySelector />, fakeServices(query('only', 10)));
    expect(container).toBeEmptyDOMElement();
  });

  it('switches between the queries', async () => {
    const services = fakeServices(query('first', 10), query('second', 20));
    await renderLoaded(
      <>
        <QuerySelector className="mine" />
        <Selected />
      </>,
      services,
    );
    const select = screen.getByRole('combobox', { name: 'Query' });
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'first',
      'second',
    ]);
    expect(select).toHaveDisplayValue('first');
    expect(select.closest('.blaster-query-selector')).toHaveClass('mine');

    await userEvent.selectOptions(select, 'second');

    expect(select).toHaveDisplayValue('second');
    expect(screen.getByTestId('selected')).toHaveTextContent('second');
  });

  it('falls back to the id of a query without a description', async () => {
    await renderLoaded(<QuerySelector />, fakeServices(query('', 10), query('second', 20)));
    expect(screen.getByRole('option', { name: '-id' })).toBeInTheDocument();
  });
});
