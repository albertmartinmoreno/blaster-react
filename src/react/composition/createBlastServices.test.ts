import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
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
  const file = { name: 'a.csv', mimeType: 'text/csv', data: 'a' };
  let revoke: Mock<(url: string) => void>;

  // jsdom has no object URLs, so there is nothing to spy on.
  beforeEach(() => {
    vi.useFakeTimers();
    revoke = vi.fn();
    URL.createObjectURL = () => 'blob:file';
    URL.revokeObjectURL = revoke;
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    Reflect.deleteProperty(URL, 'createObjectURL');
    Reflect.deleteProperty(URL, 'revokeObjectURL');
  });

  it('releases the object URL only some seconds after starting the download', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    await browserFileSaver.save(file);

    expect(click).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1000);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(9000);
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:file');
  });

  it('releases the object URL of a download that could not be started', async () => {
    const cause = new Error('blocked');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      throw cause;
    });

    const saving = browserFileSaver.save(file);

    await expect(saving).rejects.toBeInstanceOf(ExportError);
    await expect(saving).rejects.toHaveProperty('cause', cause);
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:file');
  });

  it('rejects with ExportError when there is no object URL to make', async () => {
    const cause = new Error('blocked');
    URL.createObjectURL = () => {
      throw cause;
    };

    const saving = browserFileSaver.save(file);

    await expect(saving).rejects.toBeInstanceOf(ExportError);
    await expect(saving).rejects.toHaveProperty('cause', cause);
    vi.runAllTimers();
    expect(revoke).not.toHaveBeenCalled();
  });
});
