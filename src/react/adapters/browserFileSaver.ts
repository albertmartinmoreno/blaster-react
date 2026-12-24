import { ExportError, type FileSaver } from '../../core/index';

/**
 * How long the object URL outlives the click: some browsers read the file after `click()` has
 * returned, and drop a download whose URL is already gone.
 */
const REVOKE_DELAY_MS = 4000;

/** Hands the file to the browser as a download. */
export const browserFileSaver: FileSaver = {
  async save({ name, mimeType, data }) {
    try {
      const part = typeof data === 'string' ? data : new Uint8Array(data);
      const url = URL.createObjectURL(new Blob([part], { type: mimeType }));
      try {
        // Never attached to the document, so the host page's click handlers do not see it.
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
      }
    } catch (error) {
      throw new ExportError('Could not save the file', { cause: error });
    }
  },
};
