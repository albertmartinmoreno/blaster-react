import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../styles/blaster.css';
import { AlignmentsGraphic } from './AlignmentsGraphic';
import { fakeServices, hit, hsp, query, renderLoaded } from './testSupport';

afterEach(cleanup);

const fixture = query(
  'main',
  1000,
  hit('alpha', hsp(1, 300), hsp(600, 1000)),
  hit('beta', hsp(200, 205)),
);

async function mount(containerWidth: number) {
  await page.viewport(containerWidth + 40, 720);
  await renderLoaded(
    <div style={{ width: containerWidth }}>
      <AlignmentsGraphic />
    </div>,
    fakeServices(fixture),
  );
  return document.querySelector<HTMLElement>('.blaster-graphic-scroll')!;
}

const heightOf = (element: Element) => element.getBoundingClientRect().height;

describe('AlignmentsGraphic layout', () => {
  it('stays readable and clickable in a narrow container, scrolling sideways', async () => {
    const wrapper = await mount(320);

    expect(heightOf(document.querySelector('[data-legend] text')!)).toBeGreaterThanOrEqual(11);
    const rows = document.querySelectorAll('g[data-hit-index]');
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(heightOf(row)).toBeGreaterThanOrEqual(24);
    expect(wrapper.scrollWidth).toBeGreaterThan(wrapper.clientWidth);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });

  it('fits a wide container without scrolling sideways', async () => {
    const wrapper = await mount(1200);

    expect(wrapper.scrollWidth).toBeLessThanOrEqual(wrapper.clientWidth);
  });
});
