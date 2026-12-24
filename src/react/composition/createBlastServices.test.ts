import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeParser, recordingFileSaver } from '../../core/application/testFakes';
import { read } from '../../core/parsers/testSupport';
import { BlastLoadError, ExportError, type Query } from '../../core/index';
import { browserFileSaver } from '../adapters/browserFileSaver';
import { readSource } from '../adapters/readSource';
import { createBlastServices } from '../index';

const htmlToImageLoaded = vi.hoisted(() => vi.fn());

// Stands for a chunk that cannot be fetched, and records when it is first asked for.
vi.mock('html-to-image', () => {
  htmlToImageLoaded();
  throw new Error('chunk failed to load');
});

afterEach(() => {
  vi.restoreAllMocks();
});

const query: Query = { id: 'q1', description: 'first query', length: 10, hits: [] };

describe('createBlastServices', () => {
  it('saves the table through the given file saver', async () => {
    const fileSaver = recordingFileSaver();

    await createBlastServices({ fileSaver }).exportTableCsv(query);

    expect(fileSaver.saved.map((file) => file.name)).toEqual(['alignments-table.csv']);
  });

  it('parses with the given parsers only', () => {
    const parser = fakeParser();

    createBlastServices({ parsers: [parser] }).loadReport('x');

    expect(parser.parsed).toEqual(['x']);
  });

  it.each(['generated/blastp-basic.txt', 'generated/blastp-basic.xml'])(
    'parses %s by default',
    (fixture) => {
      const report = createBlastServices().loadReport(read(fixture));

      expect(report.queries[0]?.hits.length).toBeGreaterThan(0);
    },
  );

  it('loads html-to-image on the first image export only, and reports its failure', async () => {
    const fileSaver = recordingFileSaver();
    const services = createBlastServices({ fileSaver });
    expect(htmlToImageLoaded).not.toHaveBeenCalled();

    const exporting = services.exportView(document.createElement('div'), {
      name: 'view',
      format: 'png',
    });

    await expect(exporting).rejects.toBeInstanceOf(ExportError);
    await expect(exporting).rejects.toHaveProperty('cause', expect.any(Error));
    expect(htmlToImageLoaded).toHaveBeenCalled();
    expect(fileSaver.saved).toEqual([]);
  });
});

describe('readSource', () => {
  it('returns a string as it is', async () => {
    await expect(readSource('abc')).resolves.toBe('abc');
  });

  it('reads the text of a file', async () => {
    await expect(readSource(new File(['abc'], 'a.txt'))).resolves.toBe('abc');
  });

  it('rejects with BlastLoadError when the blob cannot be read', async () => {
    const cause = new Error('unreadable');
    const blob = new Blob(['abc']);
    vi.spyOn(blob, 'text').mockRejectedValue(cause);

    const reading = readSource(blob);

    await expect(reading).rejects.toBeInstanceOf(BlastLoadError);
    await expect(reading).rejects.toHaveProperty('cause', cause);
  });
});

describe('browserFileSaver', () => {
  it('rejects with ExportError when the download cannot be started', async () => {
    const cause = new Error('blocked');
    // jsdom has no object URLs, so there is nothing to spy on.
    URL.createObjectURL = () => {
      throw cause;
    };

    try {
      const saving = browserFileSaver.save({ name: 'a.csv', mimeType: 'text/csv', data: 'a' });

      await expect(saving).rejects.toBeInstanceOf(ExportError);
      await expect(saving).rejects.toHaveProperty('cause', cause);
    } finally {
      Reflect.deleteProperty(URL, 'createObjectURL');
    }
  });
});
