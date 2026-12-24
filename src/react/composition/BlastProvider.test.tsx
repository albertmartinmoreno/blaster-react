import { act, render, screen, waitFor } from '@testing-library/react';
import { memo, StrictMode, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BlastLoadError,
  BlastParseError,
  ExportError,
  UnsupportedFormatError,
  type BlastReport,
  type Hit,
} from '../../core/index';
import { useBlastReport } from '../hooks/useBlastReport';
import { useBlastSelection } from '../hooks/useBlastSelection';
import { useExport } from '../hooks/useExport';
import { BlastProvider, type BlastProviderProps } from './BlastProvider';
import { createBlastServices, type BlastServices } from './createBlastServices';

vi.mock('./createBlastServices', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./createBlastServices')>();
  return { createBlastServices: vi.fn(actual.createBlastServices) };
});

const hsp = {} as Hit['hsps'][number];
const hit = (id: string): Hit => ({ id, description: id, length: 10, hsps: [hsp, hsp] }) as Hit;
const reportOf = (name: string): BlastReport => ({
  queries: [
    { id: `${name}-1`, description: name, length: 10, hits: [hit(`${name}-a`), hit(`${name}-b`)] },
    { id: `${name}-2`, description: name, length: 10, hits: [hit(`${name}-c`)] },
  ],
});

/** Each text loads as a report named after it. */
function fakeServices(overrides: Partial<BlastServices> = {}) {
  return {
    loadReport: vi.fn(reportOf),
    exportTableCsv: vi.fn<BlastServices['exportTableCsv']>(async () => {}),
    exportView: vi.fn<BlastServices['exportView']>(async () => {}),
    ...overrides,
  };
}

const failing = (error: unknown) =>
  fakeServices({
    loadReport: vi.fn((): BlastReport => {
      throw error;
    }),
  });

/** A `File` whose text is delivered when the test says so. */
function deferredFile() {
  const file = new File([], 'report.txt');
  let resolve!: (text: string) => void;
  let reject!: (error: unknown) => void;
  const text = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  file.text = () => text;
  return { file, resolve, reject };
}

type Api = {
  load: ReturnType<typeof useBlastReport>;
  selection: ReturnType<typeof useBlastSelection>;
  exports: ReturnType<typeof useExport>;
};
let api: Api;
let renders: number;
/** Every state a consumer saw, as `status:firstQueryId`. */
let seen: string[];

const Probe = memo(function Probe() {
  const load = useBlastReport();
  const selection = useBlastSelection();
  const exports = useExport();
  api = { load, selection, exports };
  renders += 1;
  seen.push(`${load.status}:${load.report?.queries[0]?.id ?? ''}`);
  return <p data-testid="status">{load.status}</p>;
});

type Props = Omit<BlastProviderProps, 'children'>;

function renderProvider(props: Props, { strict = false } = {}) {
  const ui = (next: Props): ReactNode => {
    const provider = (
      <BlastProvider {...next}>
        <Probe />
      </BlastProvider>
    );
    return strict ? <StrictMode>{provider}</StrictMode> : provider;
  };
  const view = render(ui(props));
  return { ...view, update: (next: Props) => view.rerender(ui(next)) };
}

const status = () => screen.getByTestId('status').textContent;
const settle = () => act(async () => {});
const untilStatus = (expected: string) => waitFor(() => expect(status()).toBe(expected));
const queryId = () => api.load.report?.queries[0]?.id;

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  renders = 0;
  seen = [];
  consoleError = vi.spyOn(console, 'error');
  vi.mocked(createBlastServices).mockClear();
});

afterEach(() => {
  expect(consoleError).not.toHaveBeenCalled();
  consoleError.mockRestore();
});

describe('loading', () => {
  it.each([undefined, null, '', '  \n'])('is idle for source %j', async (source) => {
    const services = fakeServices();
    const onError = vi.fn();
    renderProvider({ source, services, onError });
    await settle();
    expect(api.load).toEqual({ status: 'idle', report: null, error: null });
    expect(services.loadReport).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it('loads a string source', async () => {
    const services = fakeServices();
    renderProvider({ source: 'one', services });
    await untilStatus('ready');
    expect(queryId()).toBe('one-1');
    expect(api.load.error).toBeNull();
    expect(services.loadReport).toHaveBeenCalledExactlyOnceWith('one');
  });

  it('is loading while a File is read, then ready', async () => {
    const { file, resolve } = deferredFile();
    renderProvider({ source: file, services: fakeServices() });
    expect(api.load).toEqual({ status: 'loading', report: null, error: null });
    await act(async () => resolve('one'));
    expect(status()).toBe('ready');
    expect(queryId()).toBe('one-1');
  });

  it('reports a failure once through status and onError', async () => {
    const error = new BlastParseError('broken', 'text');
    const onError = vi.fn();
    renderProvider({ source: 'one', services: failing(error), onError });
    await untilStatus('error');
    expect(api.load).toEqual({ status: 'error', report: null, error });
    expect(onError).toHaveBeenCalledExactlyOnceWith(error);
  });

  it('wraps a failure that is not a BlastError', async () => {
    const cause = new TypeError('boom');
    renderProvider({ source: 'one', services: failing(cause) });
    await untilStatus('error');
    expect(api.load.error).toBeInstanceOf(BlastLoadError);
    expect(api.load.error?.cause).toBe(cause);
  });

  it('reports an unreadable File as a load error', async () => {
    const { file, reject } = deferredFile();
    renderProvider({ source: file, services: fakeServices() });
    await act(async () => reject(new Error('gone')));
    expect(api.load.error).toBeInstanceOf(BlastLoadError);
  });

  it('rejects a File that is not a report, using the default services', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    renderProvider({ source: new File([png], 'image.png', { type: 'image/png' }) });
    await untilStatus('error');
    expect(api.load.error).toBeInstanceOf(UnsupportedFormatError);
  });

  it('ignores a load that finishes after a newer one', async () => {
    const a = deferredFile();
    const b = deferredFile();
    const services = fakeServices();
    const onError = vi.fn();
    const view = renderProvider({ source: a.file, services, onError });
    view.update({ source: b.file, services, onError });
    await act(async () => b.resolve('b'));
    await act(async () => a.resolve('a'));
    expect(queryId()).toBe('b-1');
    expect(services.loadReport).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('ignores a failure of a previous source', async () => {
    const a = deferredFile();
    const onError = vi.fn();
    const services = fakeServices();
    const view = renderProvider({ source: a.file, services, onError });
    view.update({ source: 'b', services, onError });
    await act(async () => a.reject(new Error('late')));
    expect(status()).toBe('ready');
    expect(onError).not.toHaveBeenCalled();
  });

  it('never shows the previous report for a new source', async () => {
    const services = fakeServices();
    const view = renderProvider({ source: 'one', services });
    await untilStatus('ready');
    act(() => api.selection.selectHit(1));
    const next = deferredFile();
    seen = [];
    view.update({ source: next.file, services });
    expect(new Set(seen)).toEqual(new Set(['loading:']));
    expect(api.selection).toMatchObject({ query: null, hit: null, hitIndex: null, hsp: null });
    await act(async () => next.resolve('two'));
    expect(queryId()).toBe('two-1');
  });

  it('reloads a source that is returned to before the other one settled', async () => {
    const services = fakeServices();
    const view = renderProvider({ source: 'one', services });
    await untilStatus('ready');
    view.update({ source: deferredFile().file, services });
    seen = [];
    view.update({ source: 'one', services });
    // Still loading, as it was: nothing is rendered again, least of all the report held before.
    expect(seen.every((state) => state === 'loading:')).toBe(true);
    expect(api.load.status).toBe('loading');
    await untilStatus('ready');
    expect(queryId()).toBe('one-1');
  });

  it('becomes idle when the source is removed', async () => {
    const services = fakeServices();
    const view = renderProvider({ source: 'one', services });
    await untilStatus('ready');
    view.update({ source: null, services });
    expect(api.load).toEqual({ status: 'idle', report: null, error: null });
  });

  it('creates the default services once', async () => {
    const view = renderProvider({});
    view.update({ source: '' });
    view.update({ source: null });
    await settle();
    expect(createBlastServices).toHaveBeenCalledOnce();
  });

  it('does not reload when only the callbacks change', async () => {
    const services = fakeServices();
    const view = renderProvider({ source: 'one', services, onError: () => {} });
    await untilStatus('ready');
    view.update({ source: 'one', services, onError: () => {}, onHitSelect: () => {} });
    await settle();
    expect(services.loadReport).toHaveBeenCalledOnce();
  });
});

describe('selection', () => {
  async function ready(props: Props = {}, options?: { strict: boolean }) {
    const all = { source: 'one', services: fakeServices(), ...props };
    const view = renderProvider(all, options);
    await untilStatus('ready');
    return { ...view, props: all };
  }

  it('selects, pages and toggles', async () => {
    await ready();
    expect(api.selection).toMatchObject({ queryIndex: 0, hit: null, hitIndex: null, hsp: null });
    act(() => api.selection.selectHit(1));
    act(() => api.selection.pageHsp(1));
    expect(api.selection).toMatchObject({ hitIndex: 1, hspIndex: 1, hsp });
    expect(api.selection.hit?.id).toBe('one-b');
    act(() => api.selection.selectQuery(1));
    expect(api.selection).toMatchObject({ queryIndex: 1, hitIndex: null, hspIndex: 0 });
    expect(api.selection.query?.id).toBe('one-2');
    act(() => api.selection.toggleColorBy());
    act(() => api.selection.togglePalette());
    expect(api.selection).toMatchObject({ colorBy: 'evalue', palette: 'grayscale' });
  });

  it('is reset by a new source but kept for the same one', async () => {
    const view = await ready();
    act(() => api.selection.selectQuery(1));
    act(() => api.selection.selectHit(0));
    view.update({ ...view.props });
    await settle();
    expect(api.selection).toMatchObject({ queryIndex: 1, hitIndex: 0 });
    expect(view.props.services.loadReport).toHaveBeenCalledOnce();
    view.update({ ...view.props, source: 'two' });
    await untilStatus('ready');
    expect(api.selection).toMatchObject({ queryIndex: 0, hitIndex: null });
  });

  it('calls the latest onHitSelect on every selection of a hit', async () => {
    const first = vi.fn();
    const latest = vi.fn();
    const view = await ready({ onHitSelect: first });
    view.update({ ...view.props, onHitSelect: latest });
    act(() => api.selection.selectHit(0));
    act(() => api.selection.selectHit(0));
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(2);
    expect(latest).toHaveBeenLastCalledWith(api.selection.hit, api.selection.query);
  });

  it('uses the new query when both are selected in one event', async () => {
    const onHitSelect = vi.fn();
    await ready({ onHitSelect });
    act(() => {
      api.selection.selectQuery(1);
      api.selection.selectHit(0);
    });
    expect(api.selection.hit?.id).toBe('one-c');
    expect(onHitSelect).toHaveBeenCalledExactlyOnceWith(api.selection.hit, api.selection.query);
  });

  it('does not call onHitSelect for no hit or an unknown one', async () => {
    const onHitSelect = vi.fn();
    await ready({ onHitSelect });
    act(() => api.selection.selectHit(0));
    onHitSelect.mockClear();
    for (const index of [9, -1, 0.5, null]) act(() => api.selection.selectHit(index));
    expect(onHitSelect).not.toHaveBeenCalled();
    expect(api.selection.hitIndex).toBeNull();
  });

  it('keeps the dispatchers stable and ignores unrelated parent renders', async () => {
    const view = await ready({ onHitSelect: () => {} });
    const before = api.selection;
    act(() => before.selectHit(0));
    for (const name of [
      'selectQuery',
      'selectHit',
      'pageHsp',
      'toggleColorBy',
      'togglePalette',
    ] as const) {
      expect(api.selection[name]).toBe(before[name]);
    }
    const count = renders;
    view.update({ ...view.props, onHitSelect: () => {}, onError: () => {} });
    expect(renders).toBe(count);
  });

  it('calls callbacks once under StrictMode and keeps the selection', async () => {
    const onHitSelect = vi.fn();
    const view = await ready({ onHitSelect }, { strict: true });
    act(() => api.selection.selectHit(0));
    expect(onHitSelect).toHaveBeenCalledExactlyOnceWith(api.selection.hit, api.selection.query);
    view.update({ ...view.props });
    await settle();
    expect(api.selection.hitIndex).toBe(0);
    expect(onHitSelect).toHaveBeenCalledOnce();
  });

  it('calls onError once under StrictMode', async () => {
    const onError = vi.fn();
    const services = failing(new UnsupportedFormatError('no'));
    renderProvider({ source: 'one', services, onError }, { strict: true });
    await untilStatus('error');
    await settle();
    expect(onError).toHaveBeenCalledOnce();
  });
});

describe('a consumer callback that throws', () => {
  const thrown = new Error('from the host application');
  const throwing = () =>
    vi.fn(() => {
      throw thrown;
    });

  beforeEach(() => {
    consoleError.mockImplementation(() => {});
  });

  /** Asserts the single report, and clears it for the check after each test. */
  function expectReported(callback: string) {
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(callback), thrown);
    consoleError.mockClear();
  }

  it('is reported for onHitSelect, and the hit stays selected', async () => {
    const onHitSelect = throwing();
    renderProvider({ source: 'one', services: fakeServices(), onHitSelect });
    await untilStatus('ready');
    act(() => api.selection.selectHit(1));
    expect(onHitSelect).toHaveBeenCalledOnce();
    expect(api.selection.hit?.id).toBe('one-b');
    expectReported('onHitSelect');
  });

  it('is reported for onError when a load fails', async () => {
    const error = new BlastParseError('broken', 'text');
    renderProvider({ source: 'one', services: failing(error), onError: throwing() });
    await untilStatus('error');
    await settle();
    expect(api.load.error).toBe(error);
    expectReported('onError');
  });

  it('is reported for onError when an export fails, which still resolves', async () => {
    const error = new ExportError('no canvas');
    const services = fakeServices();
    vi.mocked(services.exportView).mockRejectedValueOnce(error);
    renderProvider({ services, onError: throwing() });
    await act(async () => {
      await expect(
        api.exports.exportImage(document.createElement('div'), 'view', 'png'),
      ).resolves.toBeUndefined();
    });
    expect(api.exports).toMatchObject({ error, busy: false });
    expectReported('onError');
  });
});

describe('useExport', () => {
  const target = document.createElement('div');

  it('does nothing without a report or a target', async () => {
    const services = fakeServices();
    renderProvider({ services });
    await act(() => api.exports.exportCsv());
    await act(() => api.exports.exportImage(null, 'view', 'png'));
    expect(services.exportTableCsv).not.toHaveBeenCalled();
    expect(services.exportView).not.toHaveBeenCalled();
  });

  it('exports the selected query and the given target', async () => {
    const services = fakeServices();
    renderProvider({ source: 'one', services });
    await untilStatus('ready');
    act(() => api.selection.selectQuery(1));
    await act(() => api.exports.exportCsv());
    await act(() => api.exports.exportImage(target, 'view', 'jpeg'));
    expect(services.exportTableCsv).toHaveBeenCalledExactlyOnceWith(api.selection.query);
    expect(services.exportView).toHaveBeenCalledExactlyOnceWith(target, {
      name: 'view',
      format: 'jpeg',
    });
  });

  it('keeps the error of a failure until the next success', async () => {
    const error = new ExportError('no canvas');
    const services = fakeServices();
    vi.mocked(services.exportView).mockRejectedValueOnce(error);
    const onError = vi.fn();
    renderProvider({ services, onError });
    await act(() => api.exports.exportImage(target, 'view', 'png'));
    expect(api.exports).toMatchObject({ error, busy: false });
    expect(onError).toHaveBeenCalledExactlyOnceWith(error);
    await act(() => api.exports.exportImage(target, 'view', 'png'));
    expect(api.exports).toMatchObject({ error: null, busy: false });
  });

  it('wraps a failure that is not an ExportError', async () => {
    const cause = new Error('boom');
    const services = fakeServices();
    vi.mocked(services.exportTableCsv).mockRejectedValueOnce(cause);
    renderProvider({ source: 'one', services });
    await untilStatus('ready');
    await act(() => api.exports.exportCsv());
    expect(api.exports.error).toBeInstanceOf(ExportError);
    expect(api.exports.error?.cause).toBe(cause);
  });

  it('is busy until every export has finished', async () => {
    const finish: (() => void)[] = [];
    const services = fakeServices({
      exportView: vi.fn(() => new Promise<void>((resolve) => finish.push(resolve))),
    });
    renderProvider({ services });
    act(() => {
      void api.exports.exportImage(target, 'a', 'png');
      void api.exports.exportImage(target, 'b', 'png');
    });
    expect(api.exports.busy).toBe(true);
    await act(async () => finish[0]!());
    expect(api.exports.busy).toBe(true);
    await act(async () => finish[1]!());
    expect(api.exports.busy).toBe(false);
  });

  it('tolerates an export that finishes after unmount', async () => {
    let finish!: () => void;
    const services = fakeServices({
      exportView: vi.fn(() => new Promise<void>((resolve) => (finish = resolve))),
    });
    const view = renderProvider({ services });
    let done!: Promise<void>;
    act(() => {
      done = api.exports.exportImage(target, 'a', 'png');
    });
    view.unmount();
    finish();
    await expect(done).resolves.toBeUndefined();
  });
});

it.each([useBlastReport, useBlastSelection, useExport])(
  '%o needs a provider',
  (useHook) => {
    const Lone = () => {
      useHook();
      return null;
    };
    // React logs the thrown error itself. React 18 also throws it through an event handler, which
    // jsdom prints as uncaught unless the event is cancelled.
    consoleError.mockImplementation(() => {});
    const cancel = (event: ErrorEvent) => event.preventDefault();
    window.addEventListener('error', cancel);
    try {
      expect(() => render(<Lone />)).toThrow('Blast hooks must be used inside <BlastProvider>');
    } finally {
      window.removeEventListener('error', cancel);
    }
    consoleError.mockClear();
  },
);
