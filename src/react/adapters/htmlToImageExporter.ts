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

/**
 * The library copies the scroll position into the image, which in flex and grid elements cuts off the
 * start and leaves the end blank. Scrolls to the start and returns the way back.
 */
function scrollToStart(target: HTMLElement) {
  const { scrollLeft, scrollTop } = target;
  // Nothing to undo, and an overlapping render must not record the start as the position to restore.
  if (scrollLeft === 0 && scrollTop === 0) return () => {};
  // Instant, so that `scroll-behavior: smooth` on the page does not delay it.
  const scrollTo = (left: number, top: number) =>
    target.scrollTo({ left, top, behavior: 'instant' });
  scrollTo(0, 0);
  return () => scrollTo(scrollLeft, scrollTop);
}

/** JPEG has no transparency, so what is not painted would come out black. */
function jpegBackground(target: HTMLElement) {
  // The option replaces the background of the element, so it is only given when there is none.
  if (getComputedStyle(target).backgroundColor !== 'rgba(0, 0, 0, 0)') return {};
  return { backgroundColor: '#ffffff' };
}

/**
 * Draws an element with `html-to-image`, which is only downloaded on the first export.
 *
 * Web fonts are not embedded, because that means fetching them and the library makes no network
 * requests. The library's own views hold no `<img>` and no CSS `url()`, so nothing else is fetched
 * for them. To embed web fonts or external images, pass your own `ImageExporter` to
 * `createBlastServices`.
 */
export const htmlToImageExporter: ImageExporter<HTMLElement> = {
  async render(target, format) {
    try {
      const { toBlob } = await import('html-to-image');
      const restoreScroll = scrollToStart(target);
      try {
        const blob = await toBlob(target, {
          ...wholeContent(target),
          skipFonts: true,
          type: `image/${format}`,
          ...(format === 'jpeg' && jpegBackground(target)),
        });
        if (!blob) throw new Error('The browser produced no image');
        return new Uint8Array(await blob.arrayBuffer());
      } finally {
        restoreScroll();
      }
    } catch (error) {
      throw new ExportError('Could not render the image', { cause: error });
    }
  },
};
