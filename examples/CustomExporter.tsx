import { BlastViewer, createBlastServices, ExportError, type ImageExporter } from 'blaster-react';
import { toBlob } from 'html-to-image';
import 'blaster-react/styles.css';

/** Images at three times the size, with the web fonts of the page embedded. */
const imageExporter: ImageExporter<HTMLElement> = {
  async render(target, format) {
    const blob = await toBlob(target, { type: `image/${format}`, pixelRatio: 3 });
    if (!blob) throw new ExportError('The browser produced no image');
    return new Uint8Array(await blob.arrayBuffer());
  },
};

// Made once, outside any component: a new object loads the report again.
const services = createBlastServices({ imageExporter });

export function CustomExporter({ report }: { report: string | File }) {
  return <BlastViewer source={report} services={services} />;
}
