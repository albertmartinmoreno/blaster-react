import { BlastLoadError } from '../../core/index';

/** The text of a report given as a string, or as a `Blob` such as a `File`. */
export async function readSource(source: string | Blob): Promise<string> {
  if (typeof source === 'string') return source;
  try {
    return await source.text();
  } catch (error) {
    throw new BlastLoadError('Could not read the report', { cause: error });
  }
}
