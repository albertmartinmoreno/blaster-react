import { ExportError } from '../domain/errors';
import type { FileSaver, ImageExporter } from './ports';

/** Saves an image of the target as `<name>.<format>`. */
export async function exportView<T>(
  target: T,
  opts: { name: string; format: 'png' | 'jpeg' },
  deps: { imageExporter: ImageExporter<T>; fileSaver: FileSaver },
): Promise<void> {
  const { name, format } = opts;
  try {
    const data = await deps.imageExporter.render(target, format);
    await deps.fileSaver.save({ name: `${name}.${format}`, mimeType: `image/${format}`, data });
  } catch (error) {
    if (error instanceof ExportError) throw error;
    throw new ExportError('Could not export the view', { cause: error });
  }
}
