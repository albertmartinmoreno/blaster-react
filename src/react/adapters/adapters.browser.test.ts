import { afterEach, describe, expect, it, vi } from 'vitest';
import { commands } from 'vitest/browser';
import { ExportError } from '../../core/index';
import { browserFileSaver } from './browserFileSaver';
import { htmlToImageExporter } from './htmlToImageExporter';

declare module 'vitest/browser' {
  interface BrowserCommands {
    watchForDownload: () => Promise<void>;
    takeDownload: () => Promise<{ name: string; bytes: number[] }>;
  }
}

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function mount(tag: string, style: Partial<CSSStyleDeclaration>, parent = document.body) {
  const element = document.createElement(tag);
  Object.assign(element.style, style);
  parent.append(element);
  return element;
}

/** Decodes an exported image and reads the colour of one of its pixels. */
async function decode(data: Uint8Array, type: string) {
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type }));
  const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
  context.drawImage(bitmap, 0, 0);
  return {
    width: bitmap.width,
    height: bitmap.height,
    pixel: (x: number, y: number) => Array.from(context.getImageData(x, y, 1, 1).data),
  };
}

const RED = [255, 0, 0, 255];
const BLUE = [0, 0, 255, 255];
const LIME = [0, 255, 0, 255];

describe('htmlToImageExporter', () => {
  it.each([
    ['png', [0x89, 0x50, 0x4e, 0x47]],
    ['jpeg', [0xff, 0xd8]],
  ] as const)('renders a %s', async (format, magic) => {
    const div = mount('div', { width: '40px', height: '20px' });
    div.textContent = 'hit';

    const data = await htmlToImageExporter.render(div, format);

    expect(Array.from(data.slice(0, magic.length))).toEqual(magic);
  });

  it('gives a JPEG a white background', async () => {
    const div = mount('div', { width: '40px', height: '20px' });

    const image = await decode(await htmlToImageExporter.render(div, 'jpeg'), 'image/jpeg');

    expect(image.pixel(20, 10)).toEqual([255, 255, 255, 255]);
  });

  it('renders inline SVG', async () => {
    const div = mount('div', { width: '40px', height: '20px' });
    div.innerHTML = '<svg width="40" height="20"><rect width="40" height="20" fill="red"/></svg>';

    const image = await decode(await htmlToImageExporter.render(div, 'png'), 'image/png');

    expect(image.pixel(20, 10)).toEqual(RED);
  });

  it('renders all of an element wider than the viewport inside a clipping parent', async () => {
    const parent = mount('div', { width: '100px', overflow: 'hidden' });
    const wide = mount('div', { width: `${window.innerWidth + 500}px`, display: 'flex' }, parent);
    mount('div', { flex: '1', height: '20px', background: 'blue' }, wide);
    mount('div', { width: '10px', background: 'red' }, wide);

    const image = await decode(await htmlToImageExporter.render(wide, 'png'), 'image/png');

    expect(image.width).toBe(wide.scrollWidth * window.devicePixelRatio);
    expect(image.pixel(image.width - 2, 10)).toEqual(RED);
  });

  /** A 100x10 scroller of 600x20 content, blue at its start and red at its end, scrolled away. */
  function scrolled(display: 'block' | 'flex' | 'grid') {
    const scroller = mount('div', {
      display,
      gridTemplateColumns: '10px 580px 10px',
      width: '100px',
      height: '10px',
      overflow: 'auto',
      scrollbarWidth: 'none',
    });
    const row =
      display === 'block'
        ? mount('div', { display: 'flex', width: '600px' }, scroller)
        : scroller;
    for (const [width, background] of [
      [10, 'blue'],
      [580, 'lime'],
      [10, 'red'],
    ] as const) {
      mount('div', { flex: 'none', width: `${width}px`, height: '20px', background }, row);
    }
    scroller.scrollTo(300, 5);
    return scroller;
  }

  it.each(['block', 'flex', 'grid'] as const)(
    'renders all the content of a scrolled %s element and leaves it scrolled',
    async (display) => {
      const scroller = scrolled(display);

      const image = await decode(await htmlToImageExporter.render(scroller, 'png'), 'image/png');

      expect(image.width).toBe(600 * window.devicePixelRatio);
      expect(image.height).toBe(20 * window.devicePixelRatio);
      expect(image.pixel(2, 2)).toEqual(BLUE);
      expect(image.pixel(295, 10)).toEqual(LIME);
      expect(image.pixel(598, 18)).toEqual(RED);
      expect([scroller.scrollLeft, scroller.scrollTop]).toEqual([300, 5]);
    },
  );

  it('restores the scroll position when rendering fails', async () => {
    const scroller = scrolled('flex');
    // A canvas that yields no blob is how a browser reports that it could not encode.
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(null));

    await expect(htmlToImageExporter.render(scroller, 'png')).rejects.toBeInstanceOf(ExportError);

    expect([scroller.scrollLeft, scroller.scrollTop]).toEqual([300, 5]);
  });

  it('keeps the scroll position when two renders of an element overlap', async () => {
    const scroller = scrolled('flex');

    await Promise.all([
      htmlToImageExporter.render(scroller, 'png'),
      htmlToImageExporter.render(scroller, 'jpeg'),
    ]);

    expect([scroller.scrollLeft, scroller.scrollTop]).toEqual([300, 5]);
  });

  it('makes no network request, even for a web font declared by the page', async () => {
    const style = document.createElement('style');
    style.textContent = `
      @font-face { font-family: probe; src: url('${location.origin}/probe-font.woff2'); }
    `;
    document.head.append(style);
    const div = mount('div', { fontFamily: 'probe', width: '40px', height: '20px' });
    div.textContent = 'hit';
    // Lets the browser's own request for the font finish before the spies are set.
    await document.fonts.ready;
    const fetched = vi.spyOn(window, 'fetch');
    const requested = vi.spyOn(XMLHttpRequest.prototype, 'open');

    try {
      await htmlToImageExporter.render(div, 'png');
    } finally {
      style.remove();
    }

    expect(fetched).not.toHaveBeenCalled();
    expect(requested).not.toHaveBeenCalled();
  });
});

describe('browserFileSaver', () => {
  it.each([
    ['text', 'a,é\r\n'],
    ['bytes', new TextEncoder().encode('a,é\r\n')],
  ])('downloads %s under the given name and releases the object URL', async (_, data) => {
    const create = vi.spyOn(URL, 'createObjectURL');
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    await commands.watchForDownload();
    // Faked while saving only, to run the release without waiting for it.
    vi.useFakeTimers({ toFake: ['setTimeout'] });

    await browserFileSaver.save({ name: 'table.csv', mimeType: 'text/csv', data });

    // The download has been started but not necessarily read: the URL must still be there.
    expect(revoke).not.toHaveBeenCalled();
    const download = await commands.takeDownload();
    expect(download.name).toBe('table.csv');
    expect(download.bytes).toEqual(Array.from(new TextEncoder().encode('a,é\r\n')));
    expect(create.mock.calls[0]?.[0]).toHaveProperty('type', 'text/csv');
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledExactlyOnceWith(create.mock.results[0]?.value);
    expect(document.querySelector('a')).toBeNull();
  });
});

describe('htmlToImageExporter background', () => {
  it('keeps the background of the element in a JPEG', async () => {
    const div = mount('div', { width: '40px', height: '20px', background: 'blue' });

    const image = await decode(await htmlToImageExporter.render(div, 'jpeg'), 'image/jpeg');

    const [red, green, blue] = image.pixel(20, 10) as [number, number, number];
    expect(Math.max(red, green)).toBeLessThan(10);
    expect(blue).toBeGreaterThan(245);
  });
});
