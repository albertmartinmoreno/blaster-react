import { describe, expect, it } from 'vitest';
import { ExportError } from '../domain/errors';
import { exportView } from './exportView';
import { fakeImageExporter, recordingFileSaver } from './testFakes';

const el = { id: 'view' };

describe('exportView', () => {
  it.each(['jpeg', 'png'] as const)('renders the target and saves it as %s', async (format) => {
    const data = new Uint8Array([9, 8]);
    const imageExporter = fakeImageExporter<typeof el>({ data });
    const fileSaver = recordingFileSaver();

    await exportView(el, { name: 'alignments', format }, { imageExporter, fileSaver });

    expect(imageExporter.rendered).toEqual([{ target: el, format }]);
    expect(fileSaver.saved).toEqual([
      { name: `alignments.${format}`, mimeType: `image/${format}`, data },
    ]);
  });

  it('saves nothing and rejects with an ExportError when rendering fails', async () => {
    const cause = new Error('tainted canvas');
    const imageExporter = fakeImageExporter<typeof el>({ error: cause });
    const fileSaver = recordingFileSaver();

    const result = exportView(el, { name: 'a', format: 'png' }, { imageExporter, fileSaver });

    await expect(result).rejects.toBeInstanceOf(ExportError);
    await expect(result).rejects.toMatchObject({ cause });
    expect(fileSaver.saved).toEqual([]);
  });

  it('rejects with an ExportError when saving fails', async () => {
    const cause = new Error('blocked');
    const imageExporter = fakeImageExporter<typeof el>();
    const fileSaver = recordingFileSaver(cause);

    const result = exportView(el, { name: 'a', format: 'png' }, { imageExporter, fileSaver });

    await expect(result).rejects.toBeInstanceOf(ExportError);
    await expect(result).rejects.toMatchObject({ cause });
  });

  it.each(['rendering', 'saving'])('rethrows an ExportError from %s unchanged', async (step) => {
    const error = new ExportError('blocked');
    const imageExporter = fakeImageExporter<typeof el>(step === 'rendering' ? { error } : {});
    const fileSaver = recordingFileSaver(step === 'saving' ? error : undefined);

    const result = exportView(el, { name: 'a', format: 'png' }, { imageExporter, fileSaver });

    await expect(result).rejects.toBe(error);
  });
});
