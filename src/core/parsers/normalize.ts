/** Strips a leading BOM and converts CRLF and CR line ends to LF. */
export function normalizeText(text: string): string {
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}
