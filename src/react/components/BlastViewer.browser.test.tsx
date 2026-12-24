import { act, cleanup, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { commands, page } from 'vitest/browser';
import source from '../../../fixtures/generated/blastp-two-queries.xml?raw';
import { BlastProvider } from '../composition/BlastProvider';
import { createBlastServices } from '../composition/createBlastServices';
import '../styles/blaster.css';
import { AlignmentsTable } from './AlignmentsTable';
import { AlignmentsGraphic } from './AlignmentsGraphic';
import { BlastViewer } from './BlastViewer';
import { fakeServices, hit, hsp, query } from './testSupport';

declare module 'vitest/browser' {
  interface BrowserCommands {
    emulateColorScheme: (scheme: 'light' | 'dark' | null) => Promise<void>;
  }
}

afterEach(async () => {
  cleanup();
  document.querySelectorAll('style[data-consumer]').forEach((style) => style.remove());
  await commands.emulateColorScheme(null);
});

const DARK_BG = [27, 31, 36];
const DARK_FG = [230, 233, 237];

const find = <E extends Element = HTMLElement>(selector: string) =>
  document.querySelector<E>(selector)!;

/** Renders a loaded viewer with its first hit selected. */
async function mount(theme?: 'light' | 'dark', width = 1000) {
  await page.viewport(width, 900);
  document.body.style.margin = '0';
  render(<BlastViewer source={source} theme={theme} />);
  await act(async () => {});
  await userEvent.click(find('.blaster-table tbody button'));
}

const background = () => getComputedStyle(find('.blaster-root')).backgroundColor;

/** Clicks an export button of a view and decodes the image that is downloaded. */
async function exportImage(view: string, label: 'PNG' | 'JPEG') {
  const button = [...document.querySelectorAll<HTMLButtonElement>(`${view} button`)].find(
    (candidate) => candidate.textContent === label,
  )!;
  await commands.watchForDownload();
  await userEvent.click(button);
  const { bytes } = await commands.takeDownload();
  const type = `image/${label.toLowerCase()}`;
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type }));
  const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
  context.drawImage(bitmap, 0, 0);
  const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
  const pixels = Array.from({ length: data.length / 4 }, (_, i) =>
    Array.from(data.subarray(4 * i, 4 * i + 4)),
  );
  return { width: bitmap.width, height: bitmap.height, pixels };
}

const near = (pixel: number[], rgb: number[], tolerance: number) =>
  rgb.every((channel, i) => Math.abs(pixel[i]! - channel) <= tolerance);

/** The WCAG contrast ratio of two opaque `rgb()` colours. */
function contrast(first: string, second: string) {
  const luminance = (color: string) => {
    const [r, g, b] = color.match(/\d+/g)!.map((channel) => {
      const value = Number(channel) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [low, high] = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (high! + 0.05) / (low! + 0.05);
}

const VIEWS = ['.blaster-graphic', '.blaster-table', '.blaster-alignment'];

describe('BlastViewer theming', () => {
  it('follows the colour scheme of the system', async () => {
    await commands.emulateColorScheme('light');
    await mount();
    const light = background();

    await commands.emulateColorScheme('dark');

    expect(background()).not.toBe(light);
    expect(background()).toBe(`rgb(${DARK_BG.join(', ')})`);
  });

  it.each([
    ['light', 'dark', 'rgb(255, 255, 255)'],
    ['dark', 'light', `rgb(${DARK_BG.join(', ')})`],
  ] as const)('can be forced %s on a %s system', async (theme, system, expected) => {
    await commands.emulateColorScheme(system);

    await mount(theme);

    expect(background()).toBe(expected);
  });

  it.each(['light', 'dark'] as const)('has enough contrast in %s', async (theme) => {
    await mount(theme);

    const { violations, incomplete } = await axe.run(
      {
        include: find('.blaster-root'),
        // The bars are coloured by the data, not by the theme.
        exclude: ['[data-legend] rect', '[data-query-bar]', 'g[data-hit-index] rect'],
      },
      { rules: { 'color-contrast': { enabled: true } } },
    );

    expect(violations).toEqual([]);
    // axe cannot tell what is behind SVG text, so that is measured here, and nothing else may be
    // left unjudged.
    const unjudged = incomplete
      .filter((result) => result.id === 'color-contrast')
      .flatMap((result) => result.nodes.map((node) => find(node.target.join(' '))));
    expect(unjudged.filter((element) => !element.matches('svg text'))).toEqual([]);
    const texts = document.querySelectorAll('svg text');
    expect(texts.length).toBeGreaterThan(0);
    for (const text of texts) {
      expect(contrast(getComputedStyle(text).fill, background())).toBeGreaterThanOrEqual(4.5);
    }
  });
});

/** One hit for each score bucket, the weakest first. */
const everyBucket = () =>
  fakeServices(
    query(
      'main',
      100,
      ...[30, 45, 60, 100, 300].map((score) => hit(`hit ${score}`, hsp(20, 80, { score }))),
    ),
  );

const LIGHT_GRAYS = [188, 152, 116, 86, 52].map((level) => `rgb(${level}, ${level}, ${level})`);

const paletteButton = () =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Palette'))!;

const fillsOf = (selector: string) =>
  [...document.querySelectorAll(selector)].map((element) => getComputedStyle(element).fill);

const barFills = () => ({
  legend: fillsOf('[data-legend] rect'),
  queryBar: fillsOf('[data-query-bar]')[0]!,
  hits: fillsOf('g[data-hit-index] rect'),
});

async function mountBuckets(theme?: 'light' | 'dark') {
  await page.viewport(1000, 900);
  document.body.style.margin = '0';
  // The real exporter, for the report above.
  const services = { ...createBlastServices(), loadReport: everyBucket().loadReport };
  render(<BlastViewer source="report" services={services} theme={theme} />);
  await act(async () => {});
}

const themes = [
  ['the system is light', 'light', undefined],
  ['the system is dark', 'dark', undefined],
  ['dark is forced', 'light', 'dark'],
  ['light is forced on a dark system', 'dark', 'light'],
] as const;

describe('AlignmentsGraphic grayscale', () => {
  it.each(themes)('shows the strongest matches best when %s', async (_, system, theme) => {
    await commands.emulateColorScheme(system);
    await mountBuckets(theme);

    await userEvent.click(paletteButton());

    const { legend, queryBar, hits } = barFills();
    expect(hits).toEqual(legend);
    expect(queryBar).toBe(legend[4]);
    const ratios = legend.map((fill) => contrast(fill, background()));
    expect(ratios[4]).toBeGreaterThanOrEqual(3);
    expect(ratios).toEqual([...ratios].sort((a, b) => a - b));
    const dark = background() === `rgb(${DARK_BG.join(', ')})`;
    expect(dark).toBe((theme ?? system) === 'dark');
    if (!dark) expect(legend).toEqual(LIGHT_GRAYS);
  });

  it('keeps the light ramp in a part used without the viewer', async () => {
    await commands.emulateColorScheme('dark');
    render(
      <BlastProvider source="report" services={everyBucket()}>
        <AlignmentsGraphic />
      </BlastProvider>,
    );
    await act(async () => {});

    await userEvent.click(paletteButton());

    expect(barFills()).toEqual({ legend: LIGHT_GRAYS, queryBar: LIGHT_GRAYS[4], hits: LIGHT_GRAYS });
  });

  it.each(['light', 'dark'] as const)('takes the shades a consumer sets in %s', async (theme) => {
    await mountBuckets(theme);
    await userEvent.click(paletteButton());

    find('.blaster-root').style.setProperty('--blaster-gray-5', 'rgb(1, 2, 3)');

    const { legend, queryBar, hits } = barFills();
    expect([legend[4], queryBar, hits[4]]).toEqual(Array(3).fill('rgb(1, 2, 3)'));
  });

  it.each(
    (['light', 'dark'] as const).flatMap((theme) => [
      ['PNG', theme] as const,
      ['JPEG', theme] as const,
    ]),
  )('saves a %s in %s with the shades on screen', async (format, theme) => {
    await mountBuckets(theme);
    await userEvent.click(paletteButton());
    const content = find('.blaster-graphic-content').getBoundingClientRect();
    // The middle of every bar, the legend's and the query's included.
    const bars = [...document.querySelectorAll('.blaster-graphic-svg rect')].map((bar) => {
      const { x, y, width, height } = bar.getBoundingClientRect();
      return {
        x: (x + width / 2 - content.x) / content.width,
        y: (y + height / 2 - content.y) / content.height,
        rgb: getComputedStyle(bar).fill.match(/\d+/g)!.map(Number),
      };
    });
    expect(bars).toHaveLength(11);

    const image = await exportImage('.blaster-graphic', format);

    for (const { x, y, rgb } of bars) {
      const pixel =
        image.pixels[Math.floor(y * image.height) * image.width + Math.floor(x * image.width)]!;
      // JPEG is lossy.
      expect(near(pixel, rgb, format === 'PNG' ? 1 : 6), `${pixel} is not ${rgb}`).toBe(true);
    }
  });
});

describe('BlastViewer theming by the consumer', () => {
  const CUSTOM = 'rgb(1, 2, 3)';

  /** A consumer's rule, loaded before the library's stylesheet so that order cannot help it. */
  function consumerRule(selector: string) {
    const style = document.createElement('style');
    style.dataset.consumer = '';
    style.textContent = `${selector} { --blaster-fg: ${CUSTOM}; }`;
    document.head.prepend(style);
  }

  const modes = [
    ['light', 'light', undefined],
    ['OS dark', 'dark', undefined],
    ['forced dark', 'light', 'dark'],
  ] as const;

  it.each(
    [':root', '.blaster-root', '.wrapper', '.blaster-table'].flatMap((selector) =>
      modes.map(([mode, system, theme]) => ({ selector, mode, system, theme })),
    ),
  )('takes a variable set on $selector in $mode', async ({ selector, system, theme }) => {
    await commands.emulateColorScheme(system);
    consumerRule(selector);

    render(
      <div className="wrapper">
        <BlastViewer source={source} theme={theme} />
      </div>,
    );
    await act(async () => {});

    expect(getComputedStyle(find('.blaster-table-content')).color).toBe(CUSTOM);
  });

  it('takes a variable set in the style of a part used without the viewer', async () => {
    render(
      <BlastProvider source={source}>
        <AlignmentsTable />
      </BlastProvider>,
    );
    await act(async () => {});

    find('.blaster-table').style.setProperty('--blaster-fg', CUSTOM);

    expect(getComputedStyle(find('.blaster-table-content')).color).toBe(CUSTOM);
  });
});

describe('BlastViewer fonts set by the consumer', () => {
  it.each(['query-selector', 'graphic', 'table', 'alignment'])(
    'takes a font set on the %s part by a rule loaded before the stylesheet',
    async (part) => {
      const style = document.createElement('style');
      style.dataset.consumer = '';
      style.textContent = `.mine { font-family: cursive; }`;
      document.head.prepend(style);

      await mount();
      find(`.blaster-${part}`).classList.add('mine');

      expect(getComputedStyle(find(`.blaster-${part}`)).fontFamily).toBe('cursive');
    },
  );
});

describe('BlastViewer selection callback', () => {
  const graphicRow = () => find<SVGGElement>('g[data-hit-index="0"]');
  const tableButton = () => find('.blaster-table tbody button');
  const press = (target: () => HTMLElement | SVGElement, key: string) => async () => {
    target().focus();
    await userEvent.keyboard(key);
  };

  it.each([
    ['a click on a graphic row', () => userEvent.click(graphicRow())],
    ['Enter on a graphic row', press(graphicRow, '{Enter}')],
    ['Space on a graphic row', press(graphicRow, ' ')],
    ['a click on a table button', () => userEvent.click(tableButton())],
    ['Enter on a table button', press(tableButton, '{Enter}')],
    ['Space on a table button', press(tableButton, ' ')],
  ])('is called once for %s, in strict mode', async (_, activate) => {
    const onHitSelect = vi.fn();
    render(
      <StrictMode>
        <BlastViewer source={source} onHitSelect={onHitSelect} />
      </StrictMode>,
    );
    await act(async () => {});

    await activate();

    expect(onHitSelect).toHaveBeenCalledOnce();
  });
});

describe('BlastViewer exports', () => {
  it.each(VIEWS)('saves a PNG of %s with its content', async (view) => {
    await mount('light');

    const { width, height, pixels } = await exportImage(view, 'PNG');

    expect(width).toBeGreaterThan(0);
    expect(height).toBeGreaterThan(0);
    expect(pixels.some((pixel) => !near(pixel, pixels[0]!, 0))).toBe(true);
  });

  it.each(VIEWS.flatMap((view) => [['PNG', view] as const, ['JPEG', view] as const]))(
    'saves a %s of %s in the dark theme, with its background and light text',
    async (format, view) => {
      await mount('dark');

      const { pixels } = await exportImage(view, format);

      // JPEG is lossy.
      expect(near(pixels[0]!, DARK_BG, format === 'PNG' ? 0 : 4)).toBe(true);
      expect(pixels[0]![3]).toBe(255);
      expect(pixels.some((pixel) => near(pixel, DARK_FG, 16))).toBe(true);
    },
  );

  it('saves a JPEG of the table with no black in the light theme', async () => {
    await mount('light');

    const { pixels } = await exportImage('.blaster-table', 'JPEG');

    expect(near(pixels[0]!, [255, 255, 255], 4)).toBe(true);
  });
});

describe('BlastViewer layout', () => {
  it('does not overflow the page sideways in a 320 px container', async () => {
    await mount(undefined, 320);

    expect(find('.blaster-root').getBoundingClientRect().width).toBeLessThanOrEqual(320);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });
});
