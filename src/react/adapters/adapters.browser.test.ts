import { afterEach, describe, expect, it, vi } from 'vitest';
import { commands } from 'vitest/browser';
import { browserFileSaver } from './browserFileSaver';
import { htmlToImageExporter } from './htmlToImageExporter';

declare module 'vitest/browser' {
  interface BrowserCommands {
    watchForDownload: () => Promise<void>;
    takeDownload: () => Promise<{ name: string; bytes: number[] }>;
  }
}

afterEach(() => {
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

  it('renders content that overflows a scrolled element from its start to its end', async () => {
    const scroller = mount('div', { width: '100px', overflow: 'auto', scrollbarWidth: 'none' });
    const row = mount('div', { display: 'flex', width: '600px', height: '20px' }, scroller);
    mount('div', { width: '10px', background: 'blue' }, row);
    mount('div', { width: '10px', marginLeft: 'auto', background: 'red' }, row);
    scroller.scrollLeft = 300;

    const image = await decode(await htmlToImageExporter.render(scroller, 'png'), 'image/png');

    expect(image.width).toBe(scroller.scrollWidth * window.devicePixelRatio);
    expect(image.pixel(2, 10)).toEqual(BLUE);
    expect(image.pixel(image.width - 2, 10)).toEqual(RED);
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

    await browserFileSaver.save({ name: 'table.csv', mimeType: 'text/csv', data });

    const download = await commands.takeDownload();
    expect(download.name).toBe('table.csv');
    expect(download.bytes).toEqual(Array.from(new TextEncoder().encode('a,é\r\n')));
    expect(create.mock.calls[0]?.[0]).toHaveProperty('type', 'text/csv');
    expect(revoke).toHaveBeenCalledExactlyOnceWith(create.mock.results[0]?.value);
    expect(document.querySelector('a')).toBeNull();
  });
});
