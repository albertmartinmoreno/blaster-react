import { useCallback, useState } from 'react';
import { ExportError } from '../../core/index';
import { useBlastContext } from '../composition/BlastContext';

/** Saves the view as an image, or the hit table of the selected query as CSV. Never rejects. */
export function useExport() {
  const { services, selection, notifyError } = useBlastContext();
  const { query } = selection;
  const [error, setError] = useState<ExportError | null>(null);
  const [pending, setPending] = useState(0);

  const run = useCallback(
    async (task: () => Promise<void>) => {
      setPending((count) => count + 1);
      try {
        await task();
        setError(null);
      } catch (cause) {
        const failure =
          cause instanceof ExportError ? cause : new ExportError('Could not export', { cause });
        setError(failure);
        notifyError(failure);
      } finally {
        setPending((count) => count - 1);
      }
    },
    [notifyError],
  );

  const exportImage = useCallback(
    async (target: HTMLElement | null, name: string, format: 'png' | 'jpeg') => {
      if (target) await run(() => services.exportView(target, { name, format }));
    },
    [run, services],
  );
  const exportCsv = useCallback(async () => {
    if (query) await run(() => services.exportTableCsv(query));
  }, [run, services, query]);

  return { exportImage, exportCsv, error, busy: pending > 0 };
}
