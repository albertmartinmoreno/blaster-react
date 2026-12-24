import { ExportError, type ImageExporter } from '../../core/index';

/**
 * Size options for an element whose content overflows it, so that the image holds all of it. An
 * element that fits is left to the library's own measuring.
 */
function wholeContent(target: HTMLElement) {
  const { scrollWidth, scrollHeight, clientWidth, clientHeight, offsetWidth, offsetHeight } = target;
  if (scrollWidth <= clientWidth && scrollHeight <= clientHeight) return {};
  return {
    // Borders are outside the scroll size.
    width: scrollWidth + offsetWidth - clientWidth,
    height: scrollHeight + offsetHeight - clientHeight,
    style: { boxSizing: 'border-box', maxWidth: 'none', maxHeight: 'none' },
  };
}

/** Draws an element with `html-to-image`, which is only downloaded on the first export. */
export const htmlToImageExporter: ImageExporter<HTMLElement> = {
  async render(target, format) {
    try {
      const { toBlob } = await import('html-to-image');
      const blob = await toBlob(target, {
        ...wholeContent(target),
        type: `image/${format}`,
        // JPEG has no transparency, so what is not painted would come out black.
        ...(format === 'jpeg' && { backgroundColor: '#ffffff' }),
      });
      if (!blob) throw new Error('The browser produced no image');
      return new Uint8Array(await blob.arrayBuffer());
    } catch (error) {
      throw new ExportError('Could not render the image', { cause: error });
    }
  },
};
