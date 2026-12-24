import type { BlastParser } from '../application/ports';
import { BlastParseError } from '../domain/errors';
import type { Hit, Hsp, Query } from '../domain/model';
import { normalizeText } from './normalize';

/** A slice of the report that remembers where it starts, for error messages. */
type Section = {
  readonly lines: readonly string[];
  /** Line number of `lines[0]` in the report, counting from 1. */
  readonly firstLine: number;
};

const QUERY_START = /^Query=/;
const QUERY_LABEL = /^Query= ?/;
/** How long BLAST+ lets the lines of a query's title grow, the label of the first one apart. */
const QUERY_WIDTH = 68;
const HIT_START = /^>/;
const HSP_START = /^ ?Score\s*=/;
const LENGTH = /^\s*Length\s*=\s*([\d,]+)\s*$/;
/**
 * Lines that cannot belong to a definition, so its `Length=` line is missing. A `>` line is not one
 * of them: BLAST+ wraps a title such as `one >gi|2| two` before its `>`. A wrapped definition holds no
 * blank line, though, so a `>` line after one is the first hit.
 */
const PAST_HEADER = /^(Query=|Sequences producing|\*{5}| ?Score\s*=)/;
const NO_HITS = /\*{5} No hits found \*{5}/;
const ALIGNMENT_ROW = /^(Query|Sbjct)(?=[:\s])/;
/** A row made only of gaps has no coordinates. */
const ROW = /^(?:Query|Sbjct):?\s+(?:(\d+)\s+([A-Za-z*-]+)\s+(\d+)|(-+))\s*$/;

function fail(message: string, line?: number): never {
  const where = line === undefined ? '' : ` (line ${line})`;
  throw new BlastParseError(`${message}${where}`, 'text', line);
}

/** Splits before every line matching `start`; anything ahead of the first one is dropped. */
function splitSections({ lines, firstLine }: Section, start: RegExp): Section[] {
  const starts = lines.flatMap((line, index) => (start.test(line) ? [index] : []));
  return starts.map((from, i) => ({
    lines: lines.slice(from, starts[i + 1]),
    firstLine: firstLine + from,
  }));
}

/**
 * One section per hit: its `>` line starts it, and further `>` lines before the `Length=` line are
 * the rest of a wrapped title.
 */
function splitHits({ lines, firstLine }: Section): Section[] {
  const starts: number[] = [];
  let inHeader = false;
  for (const [index, line] of lines.entries()) {
    if (inHeader) {
      inHeader = !LENGTH.test(line);
    } else if (HIT_START.test(line)) {
      starts.push(index);
      inHeader = true;
    }
  }
  return starts.map((from, i) => ({
    lines: lines.slice(from, starts[i + 1]),
    firstLine: firstLine + from,
  }));
}

/**
 * Whether BLAST+ broke the `Query=` line inside a token, so that nothing goes between `line` and
 * `next`. It breaks at the last space that fits, which it drops; in a line without one, after the
 * last comma, else after the last hyphen, else at the width. A space-free line of exactly that width
 * may also have ended at a space: it is read as cut, which keeps ids longer than the line whole.
 */
function cutsToken(line: string, next: string): boolean {
  if (/\s/.test(line) || line.length > QUERY_WIDTH) return false;
  const room = QUERY_WIDTH - line.length;
  const head = next.split(/\s/, 1)[0] ?? '';
  // After a comma or a hyphen: a space break, if what follows would have offered a later break.
  if (line.endsWith(',')) return head.length > room && !head.slice(0, room).includes(',');
  if (line.endsWith('-')) {
    return head.length > room && !line.includes(',') && !/[,-]/.test(head.slice(0, room));
  }
  return room === 0 && !/[,-]/.test(line);
}

/** The lines of a definition as one, with a space wherever wrapping removed one. */
function unwrap(lines: readonly string[], cuts: typeof cutsToken): string {
  const parts = lines.filter((line) => line.trim() !== '');
  const joined: string[] = [];
  // From the last line up: whether a line was cut depends on the token after it, which may itself
  // run over several lines. No more of what follows than a line could hold is needed.
  let rest = '';
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i] ?? '';
    const cut = cuts(part, rest);
    joined[i] = part.trim() + (cut || i === parts.length - 1 ? '' : ' ');
    rest = (cut ? part + rest : part).slice(0, QUERY_WIDTH + 1);
  }
  return joined.join('');
}

/** Reads a possibly wrapped definition and the `Length=` line that closes it. */
function parseHeader(
  { lines, firstLine }: Section,
  prefix: RegExp,
  // BLAST+ wraps the `>` lines of hits after spaces only.
  cut: typeof cutsToken = () => false,
) {
  const definition = [(lines[0] ?? '').replace(prefix, '')];
  let afterBlank = false;
  for (const [index, line] of lines.entries()) {
    if (index === 0) continue;
    const match = LENGTH.exec(line);
    if (match) {
      const length = Number((match[1] ?? '').replaceAll(',', ''));
      if (!(length > 0)) fail('Sequence length must be positive', firstLine + index);
      const description = unwrap(definition, cut);
      return { id: description.split(/\s+/)[0] ?? '', description, length, end: index };
    }
    if (PAST_HEADER.test(line) || (afterBlank && HIT_START.test(line))) break;
    afterBlank ||= line.trim() === '';
    definition.push(line);
  }
  return fail('Missing sequence length', firstLine);
}

function parseEValue(text: string): number {
  // BLAST abbreviates 1e-100 as e-100.
  return Number(text.startsWith('e') ? `1${text}` : text);
}

function parseStatistics({ lines, firstLine }: Section) {
  // The statistics come before the alignment; what follows it may hold free text.
  const alignment = lines.findIndex((line) => ALIGNMENT_ROW.test(line));
  const text = lines.slice(0, alignment < 0 ? undefined : alignment).join('\n');
  const score = Number(/Score\s*=\s*([\d.e+-]+)\s+bits/.exec(text)?.[1]);
  const eValue = parseEValue(/Expect(?:\(\d+\))?\s*=\s*([\d.e+-]+)/.exec(text)?.[1] ?? '?');
  const identities = /Identities\s*=\s*(\d+)\/(\d+)/.exec(text);
  const isMeasure = (value: number) => Number.isFinite(value) && value >= 0;
  if (!isMeasure(score) || !isMeasure(eValue) || !identities) {
    fail('Incomplete HSP statistics', firstLine);
  }
  const alignLength = Number(identities[2]);
  const bounded = (name: string, written: number) =>
    written <= alignLength ? written : fail(`${name} exceed the alignment length`, firstLine);
  /** An optional `name = count/length` field; a field that is there must be readable. */
  const optional = (name: string) => {
    if (!new RegExp(`${name}\\s*=`).test(text)) return undefined;
    const match = new RegExp(`${name}\\s*=\\s*(\\d+)/\\d+`).exec(text);
    return match ? bounded(name, Number(match[1])) : fail(`Malformed ${name}`, firstLine);
  };
  const identical = bounded('Identities', Number(identities[1]));
  return {
    score,
    eValue,
    identities: identical,
    // Nucleotide reports omit positives: only identical bases count, as in the XML output.
    positives: optional('Positives') ?? identical,
    gaps: optional('Gaps') ?? 0,
    alignLength,
  };
}

function parseRow(line: string, lineNumber: number) {
  const match = ROW.exec(line);
  if (!match) fail('Malformed alignment line', lineNumber);
  const [, start, residues, end, gapsOnly] = match;
  const sequence = residues ?? gapsOnly ?? '';
  return {
    sequence,
    // Only the end coordinate follows the sequence; its letters may also occur in "Query".
    column: line.lastIndexOf(sequence),
    start: start === undefined ? undefined : Number(start),
    end: end === undefined ? undefined : Number(end),
  };
}

/**
 * Checks each row's coordinates against its residues, so that a cut or damaged number is not read
 * as a position. One side of an HSP counts 1 position per residue, or 3 if it was translated,
 * which only an HSP with a `Frame` line can have been.
 */
function coordinateCheck(translated: boolean) {
  let positions: number | undefined;
  return ({ sequence, start, end }: ReturnType<typeof parseRow>, lineNumber: number) => {
    if (start === undefined || end === undefined) return;
    const residues = sequence.replaceAll('-', '').length;
    const span = Math.abs(end - start) + 1;
    positions ??= translated && span === 3 * residues ? 3 : 1;
    if (span !== positions * residues) {
      fail('Alignment coordinates do not match the residues', lineNumber);
    }
  };
}

/** Joins the wrapped Query / midline / Sbjct blocks of one HSP. */
function parseAlignment({ lines, firstLine }: Section) {
  let querySeq = '';
  let midline = '';
  let subjectSeq = '';
  let queryStart: number | undefined;
  let queryEnd: number | undefined;
  let subjectStart: number | undefined;
  let subjectEnd: number | undefined;
  const translated = lines.some((line) => /^ ?Frame\s*=/.test(line));
  const checkQuery = coordinateCheck(translated);
  const checkSubject = coordinateCheck(translated);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (!ALIGNMENT_ROW.test(line)) continue;
    const subjectLine = lines[i + 2] ?? '';
    if (!line.startsWith('Query') || !subjectLine.startsWith('Sbjct')) {
      fail('Incomplete alignment block', firstLine + i);
    }
    const query = parseRow(line, firstLine + i);
    const subject = parseRow(subjectLine, firstLine + i + 2);
    const width = query.sequence.length;
    if (subject.sequence.length !== width) fail('Uneven alignment block', firstLine + i);
    checkQuery(query, firstLine + i);
    checkSubject(subject, firstLine + i + 2);

    querySeq += query.sequence;
    subjectSeq += subject.sequence;
    // The midline starts in the same column as the sequences and may be right-trimmed.
    midline += (lines[i + 1] ?? '').slice(query.column, query.column + width).padEnd(width);
    queryStart ??= query.start;
    queryEnd = query.end ?? queryEnd;
    subjectStart ??= subject.start;
    subjectEnd = subject.end ?? subjectEnd;
    i += 2;
  }

  if (
    queryStart === undefined ||
    queryEnd === undefined ||
    subjectStart === undefined ||
    subjectEnd === undefined
  ) {
    fail('HSP without an alignment', firstLine);
  }
  return { queryStart, queryEnd, subjectStart, subjectEnd, querySeq, midline, subjectSeq };
}

function parseHsp(section: Section): Hsp {
  const statistics = parseStatistics(section);
  const alignment = parseAlignment(section);
  if (alignment.querySeq.length !== statistics.alignLength) {
    fail('Alignment is shorter or longer than its statistics say', section.firstLine);
  }
  return { ...statistics, ...alignment };
}

function parseHit(section: Section): Hit {
  const { id, description, length } = parseHeader(section, HIT_START);
  const hsps = splitSections(section, HSP_START).map(parseHsp);
  if (hsps.length === 0) fail('Hit without alignments', section.firstLine);
  return { id, description, length, hsps };
}

function parseQuery(section: Section): Query {
  const { id, description, length, end } = parseHeader(section, QUERY_LABEL, cutsToken);
  // Only what follows the query's own header can hold hits: its title may wrap before a ">".
  const results = {
    lines: section.lines.slice(end + 1),
    firstLine: section.firstLine + end + 1,
  };
  const hits = splitHits(results).map(parseHit);
  if (hits.length === 0 && !section.lines.some((line) => NO_HITS.test(line))) {
    fail('Query has neither alignments nor a "No hits found" notice', section.firstLine);
  }
  return { id, description, length, hits };
}

/** Parser for the pairwise text report (`-outfmt 0`). */
export const textParser: BlastParser = {
  format: 'text',

  canParse(text) {
    const report = normalizeText(text);
    return !/^\s*<(\?xml|BlastOutput)/.test(report) && /^Query=/m.test(report);
  },

  parse(text) {
    const lines = normalizeText(text).split('\n');
    const queries = splitSections({ lines, firstLine: 1 }, QUERY_START).map(parseQuery);
    if (queries.length === 0) fail('No "Query=" section found');
    return { queries };
  },
};
