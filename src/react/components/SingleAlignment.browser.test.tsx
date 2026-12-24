import { cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../styles/blaster.css';
import { useBlastSelection } from '../hooks/useBlastSelection';
import { SingleAlignment } from './SingleAlignment';
import { fakeServices, hit, hsp, query, renderLoaded } from './testSupport';

afterEach(cleanup);

const sequence = 'ACDEFGHIKLMNPQRSTVWY'.repeat(6);
const fixture = query(
  'main',
  1000,
  hit(`alpha ${'a long description '.repeat(15)}${'x'.repeat(80)}`, {
    ...hsp(1, 120),
    subjectStart: 1000,
    subjectEnd: 1119,
    querySeq: sequence,
    midline: sequence.replaceAll('A', ' '),
    subjectSeq: sequence.replaceAll('C', '-').replace('A', 'X'),
    alignLength: 120,
  }),
);

function Select() {
  const { selectHit } = useBlastSelection();
  return (
    <button type="button" onClick={() => selectHit(0)}>
      select
    </button>
  );
}

async function mount(containerWidth: number) {
  await page.viewport(containerWidth, 720);
  document.body.style.margin = '0';
  await renderLoaded(
    <div style={{ width: containerWidth }}>
      <Select />
      <SingleAlignment />
    </div>,
    fakeServices(fixture),
  );
  await userEvent.click(document.querySelector('button')!);
  return {
    wrapper: document.querySelector<HTMLElement>('.blaster-alignment-scroll')!,
    content: document.querySelector<HTMLElement>('.blaster-alignment-content')!,
    blocks: [...document.querySelectorAll('pre')],
  };
}

/** The left edge of the character at `column` of each line of a block. */
function columnPositions(block: Element, column: number) {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const positions: number[] = [];
  let index = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (const [offset, char] of [...node.textContent!].entries()) {
      if (index === column) {
        const range = document.createRange();
        range.setStart(node, offset);
        range.setEnd(node, offset + 1);
        positions.push(range.getBoundingClientRect().x);
      }
      index = char === '\n' ? 0 : index + 1;
    }
  }
  return positions;
}

describe('SingleAlignment layout', () => {
  it('scrolls the alignment, not the page, in a narrow container', async () => {
    const { wrapper, content, blocks } = await mount(320);

    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    expect(wrapper.scrollWidth).toBeGreaterThan(wrapper.clientWidth);
    // The exported element holds whole lines without scrolling.
    expect(content.scrollWidth).toBeLessThanOrEqual(content.clientWidth);
    for (const block of blocks) {
      expect(block.scrollWidth).toBeLessThanOrEqual(block.clientWidth);
    }
  });

  it('aligns the columns of the query, midline and subject rows', async () => {
    const { blocks } = await mount(320);
    // The tenth residue, after the label and the coordinate.
    const tenth = 'Query      1 '.length + 9;

    expect(blocks).toHaveLength(2);
    for (const block of blocks) {
      for (const column of [tenth, tenth + 40]) {
        const positions = columnPositions(block, column);
        expect(positions).toHaveLength(3);
        expect(Math.max(...positions) - Math.min(...positions)).toBeLessThan(0.5);
      }
    }
  });
});
