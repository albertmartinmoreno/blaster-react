import {
  exportTableCsv,
  exportView,
  loadReport,
  textParser,
  xmlParser,
  type BlastParser,
  type BlastReport,
  type FileSaver,
  type ImageExporter,
  type Query,
} from '../../core/index';
import { browserFileSaver } from '../adapters/browserFileSaver';
import { htmlToImageExporter } from '../adapters/htmlToImageExporter';

export type BlastServiceOverrides = Partial<{
  parsers: readonly BlastParser[];
  imageExporter: ImageExporter<HTMLElement>;
  fileSaver: FileSaver;
}>;

/** The use cases, bound to their adapters. */
export type BlastServices = {
  loadReport(text: string): BlastReport;
  exportTableCsv(query: Query): Promise<void>;
  exportView(target: HTMLElement, opts: { name: string; format: 'png' | 'jpeg' }): Promise<void>;
};

/**
 * The one place where adapters are chosen. It touches no browser API, so it is safe to call while
 * rendering and on a server.
 */
export function createBlastServices({
  parsers = [textParser, xmlParser],
  imageExporter = htmlToImageExporter,
  fileSaver = browserFileSaver,
}: BlastServiceOverrides = {}): BlastServices {
  return {
    loadReport: (text) => loadReport(text, { parsers }),
    exportTableCsv: (query) => exportTableCsv(query, { fileSaver }),
    exportView: (target, opts) => exportView(target, opts, { imageExporter, fileSaver }),
  };
}
