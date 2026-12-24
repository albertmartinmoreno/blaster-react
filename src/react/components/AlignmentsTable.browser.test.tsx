import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../styles/blaster.css';
import { AlignmentsTable } from './AlignmentsTable';
import { fakeServices, hit, hsp, query, renderLoaded } from './testSupport';

afterEach(cleanup);

const fixture = query(
  'main',
  1000,
  hit(`alpha ${'a long description '.repeat(15)}${'x'.repeat(80)}`, hsp(1, 300)),
  hit('beta', hsp(200, 205)),
);

async function mount(containerWidth: number) {
  await page.viewport(containerWidth, 720);
  document.body.style.margin = '0';
  await renderLoaded(
    <div style={{ width: containerWidth }}>
      <AlignmentsTable />
    </div>,
    fakeServices(fixture),
  );
  return {
    wrapper: document.querySelector<HTMLElement>('.blaster-table-scroll')!,
    content: document.querySelector<HTMLElement>('.blaster-table-content')!,
    table: document.querySelector('table')!,
    buttons: [...document.querySelectorAll<HTMLElement>('tbody button')],
  };
}

const sizeOf = (element: Element) => element.getBoundingClientRect();

describe('AlignmentsTable layout', () => {
  it('scrolls the table, not the page, in a narrow container', async () => {
    const { wrapper, content, table, buttons } = await mount(320);

    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    expect(wrapper.scrollWidth).toBeGreaterThan(wrapper.clientWidth);
    // The exported element holds the whole table without scrolling.
    expect(content.scrollWidth).toBeLessThanOrEqual(content.clientWidth);
    expect(sizeOf(content).width).toBeGreaterThanOrEqual(sizeOf(table).width);
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(sizeOf(button).height).toBeGreaterThanOrEqual(24);
      // Wrapped rather than cut off, and not squeezed to a sliver.
      expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth);
    }
    expect(sizeOf(buttons[0]!).width).toBeGreaterThanOrEqual(150);
  });

  it('fits a wide container without scrolling sideways', async () => {
    const { wrapper } = await mount(1200);

    expect(wrapper.scrollWidth).toBeLessThanOrEqual(wrapper.clientWidth);
  });
});
