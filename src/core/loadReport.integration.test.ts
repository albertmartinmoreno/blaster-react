/** `loadReport` with the real parsers, which the application layer may not import. */
import { describe, expect, it } from 'vitest';
import { loadReport } from './application/loadReport';
import { UnsupportedFormatError } from './domain/errors';
import { textParser } from './parsers/textParser';
import { xmlParser } from './parsers/xmlParser';

const parsers = [xmlParser, textParser];

/** The first 2 kB of a PNG: signature, IHDR chunk, then bytes standing in for compressed data. */
const png = Uint8Array.from({ length: 2048 }, (_, i) => (i * 167 + 13) % 256);
png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]);

const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0, 0x08, 0, 0, 0, 0, 0]);

describe('loadReport with the real parsers', () => {
  it.each([
    ['a PNG', new TextDecoder().decode(png)],
    ['a ZIP header', new TextDecoder().decode(zip)],
    // BLAST XML2 (`-outfmt 14` and `16`), another schema altogether.
    ['BLAST XML2', '<?xml version="1.0"?>\n<BlastOutput2\nxmlns="http://www.ncbi.nlm.nih.gov">\n'],
    ['BLAST XML2 without a declaration', '<BlastOutput2></BlastOutput2>'],
    ['a FASTA file', '>sp|P69905|HBA_HUMAN Hemoglobin\nMVLSPADKTNVKAAWGKVGAHAGEY\n'],
  ])('rejects %s as an unsupported format', (_, text) => {
    expect(() => loadReport(text, { parsers })).toThrow(UnsupportedFormatError);
  });
});
