/** In-memory implementations of the ports, for tests. Not part of the public API. */
import type { BlastReport } from '../domain/model';
import type { BlastParser, FileSaver, ImageExporter } from './ports';

type FakeParserOptions = {
  readonly format?: BlastParser['format'];
  readonly accepts?: boolean;
  readonly report?: BlastReport;
  /** Thrown by `parse` instead of returning a report. */
  readonly error?: unknown;
};

export function fakeParser({
  format = 'text',
  accepts = true,
  report = { queries: [{ id: 'q', description: 'q', length: 1, hits: [] }] },
  error,
}: FakeParserOptions = {}) {
  const parsed: string[] = [];
  const parser: BlastParser = {
    format,
    canParse: () => accepts,
    parse(text) {
      parsed.push(text);
      if (error !== undefined) throw error;
      return report;
    },
  };
  return { ...parser, parsed };
}

/** Records what it is asked to save; rejects with `error` when one is given. */
export function recordingFileSaver(error?: unknown) {
  const saved: Parameters<FileSaver['save']>[0][] = [];
  const saver: FileSaver = {
    async save(file) {
      if (error !== undefined) throw error;
      saved.push(file);
    },
  };
  return { ...saver, saved };
}

/** Records what it is asked to render; rejects with `error` when one is given. */
export function fakeImageExporter<T>({
  data = new Uint8Array([1, 2, 3]),
  error,
}: { readonly data?: Uint8Array; readonly error?: unknown } = {}) {
  const rendered: { target: T; format: 'png' | 'jpeg' }[] = [];
  const exporter: ImageExporter<T> = {
    async render(target, format) {
      rendered.push({ target, format });
      if (error !== undefined) throw error;
      return data;
    },
  };
  return { ...exporter, rendered };
}
