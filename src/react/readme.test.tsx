/**
 * Keeps the README honest: its code blocks are the files of `examples/`, which are run here (and
 * type-checked, by `npm run typecheck` and against the built package by `npm run check:package`).
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as core from 'blaster-react/core';
import { toBlob } from 'html-to-image';
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CustomExporter } from '../../examples/CustomExporter';
import { Parts } from '../../examples/Parts';
import { QuickStart } from '../../examples/QuickStart';
import report from '../../fixtures/generated/blastp-basic.xml?raw';

// From disk, because Vitest gives stylesheets as empty strings. Paths are from the project root.
const read = (path: string) => readFileSync(path, 'utf8');
const readme = read('README.md');
const stylesheet = read('src/react/styles/blaster.css');
const examples = new Map(
  readdirSync('examples').map((file) => [`examples/${file}`, read(`examples/${file}`)]),
);

vi.mock('html-to-image', () => ({ toBlob: vi.fn(async () => new Blob(['image'])) }));

const settle = () => act(async () => {});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the README', () => {
  const blocks = [...readme.matchAll(/(?:<!-- example: (\S+) -->\n)?```(\w*)\n([\s\S]*?)```/g)];

  it('takes all its code, commands aside, from examples/', () => {
    for (const [, path, language, code] of blocks) {
      if (language === 'sh' || language === '') continue;
      expect(path, `block without an example:\n${code}`).toBeDefined();
      expect(code).toBe(examples.get(path!));
    }
  });

  it('shows every example', () => {
    const shown = blocks.flatMap(([, path]) => path ?? []);

    expect(shown.sort()).toEqual([...examples.keys()].sort());
  });

  it('names every theming variable, and no other', () => {
    const variables = (text: string) => [...new Set(text.match(/--blaster-[a-z-]+/g))].sort();

    expect(variables(stylesheet).length).toBeGreaterThan(10);
    expect(variables(readme)).toEqual(variables(stylesheet));
    expect(variables(stylesheet)).toEqual(
      expect.arrayContaining(variables(examples.get('examples/theme.css')!)),
    );
  });

  it('documents every value that blaster-react/core exports', () => {
    const names = Object.keys(core);

    expect(names.length).toBeGreaterThan(20);
    expect(names.filter((name) => !new RegExp(`\\b${name}\\b`).test(readme))).toEqual([]);
    expect(readme).toContain('BlastServiceOverrides');
  });
});

describe('the README examples', () => {
  it('QuickStart shows the chosen file and reports the selected hit', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    render(<QuickStart />);

    await userEvent.upload(
      screen.getByLabelText(/BLAST result/),
      new File([report], 'report.xml'),
    );
    await screen.findByRole('table');
    await userEvent.click(document.querySelector('.blaster-table tbody button')!);

    expect(log).toHaveBeenCalledOnce();
  });

  it('Parts lays out the views with its own summary', async () => {
    render(<Parts report={report} />);
    await settle();

    expect(screen.getByText(/^\d+ hits/)).toBeInTheDocument();
    await userEvent.click(document.querySelector('.blaster-table tbody button')!);
    expect(screen.getByText(/^\d+ hits, showing \S+$/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /^Alignment of / })).toBeInTheDocument();
  });

  describe('CustomExporter', () => {
    // jsdom has neither object URLs nor downloads.
    beforeEach(() => {
      URL.createObjectURL = () => 'blob:image';
      URL.revokeObjectURL = () => {};
    });

    afterEach(() => {
      // The saver releases the URL later, on a fake timer: going back to the real ones drops it, so
      // nothing is left to call the stubs. Safe also when the test failed before faking them.
      vi.useRealTimers();
      Reflect.deleteProperty(URL, 'createObjectURL');
      Reflect.deleteProperty(URL, 'revokeObjectURL');
    });

    it('renders images with its own exporter', async () => {
      const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      render(<CustomExporter report={report} />);
      await settle();
      vi.useFakeTimers({ toFake: ['setTimeout'] });

      fireEvent.click(screen.getAllByRole('button', { name: 'PNG' })[0]!);
      await settle();

      expect(toBlob).toHaveBeenCalledExactlyOnceWith(expect.any(HTMLElement), {
        type: 'image/png',
        pixelRatio: 3,
      });
      expect(download).toHaveBeenCalledOnce();
    });
  });
});
