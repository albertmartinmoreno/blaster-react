import type { BlastParser } from '../application/ports';
import { BlastParseError } from '../domain/errors';
import type { Hit, Hsp, Query } from '../domain/model';
import { normalizeText } from './normalize';

/** `makeblastdb` without `-parse_seqids` numbers the sequences. */
const ORDINAL_ID = /^gnl\|BL_ORD_ID\|/;
/** The accession BLAST makes up for the sequences of a `-subject` file. */
const SUBJECT_ACCESSION = /^Subject_\d+$/;
/** What BLAST writes as the definition of a sequence that has none. */
const NO_DEFINITION = 'No definition line';
/** What BLAST writes instead for a query without one, when it parses the query's id. */
const UNNAMED = 'unnamed protein product';
/** The `<Iteration_query-ID>` of a query whose id BLAST did not parse. */
const QUERY_NUMBER = /^Query_\d+$/;
/** The start of a further definition, when identical sequences are merged into one hit. */
const MERGED_ID = / >([a-z]{2,3}\|\S+)/g;
/** How BLAST writes a count or a coordinate, and a score or an e-value: none is ever negative. */
const INTEGER = /^\d+$/;
const DECIMAL = /^(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
const ENTITY = /&(amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);/g;
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function fail(message: string): never {
  throw new BlastParseError(message, 'xml');
}

/**
 * The content of every `<tag>` element, in order. Elements of one name never nest in BLAST XML,
 * so opening and closing tags must alternate. A single pass keeps this linear on damaged input.
 */
function elements(xml: string, tag: string): string[] {
  const tags = new RegExp(`<(/?)${tag}(?=[\\s/>])[^<>]*>`, 'g');
  const contents: string[] = [];
  let contentStart: number | undefined;
  for (const match of xml.matchAll(tags)) {
    if (match[1]) {
      if (contentStart === undefined) fail(`Unexpected </${tag}>`);
      contents.push(xml.slice(contentStart, match.index));
      contentStart = undefined;
    } else {
      if (contentStart !== undefined) fail(`Unclosed <${tag}>`);
      if (match[0].endsWith('/>')) contents.push('');
      else contentStart = match.index + match[0].length;
    }
  }
  if (contentStart !== undefined) fail(`Unclosed <${tag}>`);
  return contents;
}

function decodeEntity(entity: string, name: string): string {
  if (!name.startsWith('#')) return NAMED_ENTITIES[name] ?? entity;
  const code = Number(name.startsWith('#x') ? `0${name.slice(1)}` : name.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
}

/** The decoded content of the first `<tag>` element, with its white space untouched. */
function text(xml: string, tag: string): string | undefined {
  return elements(xml, tag)[0]?.replace(ENTITY, decodeEntity);
}

function required(xml: string, tag: string): string {
  return text(xml, tag) ?? fail(`Missing <${tag}>`);
}

function number(xml: string, tag: string, syntax: RegExp): number {
  const written = required(xml, tag).trim();
  const value = Number(written);
  if (!syntax.test(written) || !Number.isFinite(value)) {
    fail(`<${tag}> is not a non-negative ${syntax === INTEGER ? 'integer' : 'number'}`);
  }
  return value;
}

function positive(xml: string, tag: string): number {
  const value = number(xml, tag, INTEGER);
  if (value === 0) fail(`<${tag}> must be positive`);
  return value;
}

/**
 * The coordinates as the text report prints them: descending on a negative strand or frame.
 * BLAST XML writes some of these ascending (translated queries) and others already descending
 * (nucleotide subjects).
 */
function coordinates(hsp: string, side: 'query' | 'hit') {
  const from = positive(hsp, `Hsp_${side}-from`);
  const to = positive(hsp, `Hsp_${side}-to`);
  const reversed = Number(text(hsp, `Hsp_${side}-frame`) ?? 0) < 0;
  return reversed && from < to ? ([to, from] as const) : ([from, to] as const);
}

function parseHsp(hsp: string): Hsp {
  const alignLength = positive(hsp, 'Hsp_align-len');
  const aligned = (tag: string) => {
    const sequence = required(hsp, tag);
    if (sequence.length !== alignLength) fail(`<${tag}> does not match <Hsp_align-len>`);
    return sequence;
  };
  /** A number of alignment columns. */
  const count = (tag: string) => {
    const value = number(hsp, tag, INTEGER);
    if (value > alignLength) fail(`<${tag}> exceeds <Hsp_align-len>`);
    return value;
  };
  const identities = count('Hsp_identity');
  const [queryStart, queryEnd] = coordinates(hsp, 'query');
  const [subjectStart, subjectEnd] = coordinates(hsp, 'hit');
  return {
    score: number(hsp, 'Hsp_bit-score', DECIMAL),
    eValue: number(hsp, 'Hsp_evalue', DECIMAL),
    identities,
    // Both are optional in the DTD.
    positives: text(hsp, 'Hsp_positive') === undefined ? identities : count('Hsp_positive'),
    gaps: text(hsp, 'Hsp_gaps') === undefined ? 0 : count('Hsp_gaps'),
    alignLength,
    queryStart,
    queryEnd,
    subjectStart,
    subjectEnd,
    querySeq: aligned('Hsp_qseq'),
    midline: aligned('Hsp_midline'),
    subjectSeq: aligned('Hsp_hseq'),
  };
}

/** A sequence id as the text report prints it: `gi|1|ref|NP_1.1|` appears as `NP_1.1`. */
function printedId(id: string): string {
  const parts = id.replace(/^gi\|\d+\|(?=.)/, '').split('|');
  const [type, first = '', second = '', third = ''] = parts;
  if (type === 'gnl') return `${first}:${second}`;
  if (type === 'pdb') return `${first}_${second}`;
  if (type === 'pat') return `${first}${second}_${third}`;
  // `pir||NAME` and `prf||NAME` have no accession, and a bare `gi|1` has nothing else.
  return type === 'gi' || !first ? id : first;
}

/** The id and description that the text report shows on the hit's `>` line. */
function hitName(hit: string) {
  const id = required(hit, 'Hit_id').trim();
  const definition = required(hit, 'Hit_def').trim();
  // Without a database of parsed ids, `Hit_def` already holds the whole line.
  const whole = ORDINAL_ID.test(id) || SUBJECT_ACCESSION.test(text(hit, 'Hit_accession') ?? '');
  let description = definition;
  if (!whole) {
    const title =
      definition === NO_DEFINITION
        ? ''
        : definition.replace(MERGED_ID, (_, other: string) => ` ${printedId(other)}`);
    description = `${printedId(id)} ${title}`.trim();
  }
  return { id: description.split(/\s+/)[0] ?? '', description };
}

function parseHit(hit: string): Hit {
  const hsps = elements(hit, 'Hsp').map(parseHsp);
  if (hsps.length === 0) fail('Hit without alignments');
  return { ...hitName(hit), length: positive(hit, 'Hit_len'), hsps };
}

/**
 * The DTD makes `<Iteration_hits>` optional: a query without hits has it empty, or not at all. Hits
 * without it mean a damaged report, not a query that matched nothing.
 */
function parseHits(iteration: string): Hit[] {
  const [list] = elements(iteration, 'Iteration_hits');
  if (list !== undefined) return elements(list, 'Hit').map(parseHit);
  if (elements(iteration, 'Hit').length > 0) fail('<Hit> outside <Iteration_hits>');
  return [];
}

/**
 * The id and description that the text report shows on the `Query=` line. With `-parse_deflines` the
 * id is apart from the definition; unlike a hit's, it is already written as the text report prints
 * it, and the ids of merged definitions are left alone.
 */
function queryName(iteration: string) {
  const id = text(iteration, 'Iteration_query-ID')?.trim() ?? '';
  let description = required(iteration, 'Iteration_query-def').trim();
  if (id && !QUERY_NUMBER.test(id)) {
    const title = description === NO_DEFINITION || description === UNNAMED ? '' : description;
    description = `${id} ${title}`.trim();
  }
  return { id: description.split(/\s+/)[0] ?? '', description };
}

function parseQuery(iteration: string): Query {
  return {
    ...queryName(iteration),
    length: positive(iteration, 'Iteration_query-len'),
    hits: parseHits(iteration),
  };
}

function canParse(text: string): boolean {
  // `<BlastOutput2` is BLAST XML2, another schema, which is not supported.
  return /<BlastOutput(?!2)/.test(text);
}

/** The queries of one `<BlastOutput>` document. */
function parseDocument(root: string): Query[] {
  const queries = elements(root, 'Iteration').map(parseQuery);
  if (queries.length === 0) fail('No <Iteration> found');
  return queries;
}

/** Parser for the XML report (`-outfmt 5`). */
export const xmlParser: BlastParser = {
  format: 'xml',

  canParse,

  parse(text) {
    const report = normalizeText(text);
    if (!canParse(report)) fail('Not a BLAST XML report');
    // Concatenated reports hold one document each; their queries all count.
    const queries = elements(report, 'BlastOutput').flatMap(parseDocument);
    if (queries.length === 0) fail('No <BlastOutput> element found');
    return { queries };
  },
};
