import { memo, useMemo, useRef, type CSSProperties } from 'react';
import {
  formatEValue,
  formatScore,
  matchPercent,
  residueColor,
  residueTextColor,
  type Hsp,
} from '../../core/index';
import { useBlastSelection } from '../hooks/useBlastSelection';
import { useExport } from '../hooks/useExport';
import { ExportButtons } from './ExportButtons';

const DEFAULT_LINE_LENGTH = 60;
const MIN_LINE_LENGTH = 10;
const MAX_FILE_STEM = 80;

/** What `residueColor` gives for a character it does not know. */
const NO_COLOR = '#FFFFFF';

type AlignmentRow = {
  readonly sequence: string;
  /** Coordinates of the first and last residue of the row; absent if it is all gaps. */
  readonly start?: number;
  readonly end?: number;
};

type AlignmentBlock = {
  readonly query: AlignmentRow;
  readonly midline: string;
  readonly subject: AlignmentRow;
};

const countResidues = (sequence: string) => sequence.replaceAll('-', '').length;

/**
 * Cuts one side of an HSP into rows with their coordinates. A residue spans 1 coordinate unit, or 3
 * on a translated side, and coordinates count down when the start is past the end.
 */
function splitRows(
  sequence: string,
  start: number,
  end: number,
  lineLength: number,
): AlignmentRow[] {
  const span = (Math.abs(end - start) + 1) / countResidues(sequence);
  // Anything else is damaged data, which is still worth showing.
  const step = span === 3 ? 3 : 1;
  const direction = start > end ? -1 : 1;

  const rows: AlignmentRow[] = [];
  let next = start;
  let lastNumbered = -1;
  for (let from = 0; from < sequence.length; from += lineLength) {
    const part = sequence.slice(from, from + lineLength);
    const units = step * countResidues(part);
    if (units === 0) {
      rows.push({ sequence: part });
      continue;
    }
    lastNumbered = rows.length;
    rows.push({ sequence: part, start: next, end: next + direction * (units - 1) });
    next += direction * units;
  }

  // The alignment ends where the report says, even if the residues do not add up to it.
  const last = rows[lastNumbered];
  if (last) rows[lastNumbered] = { ...last, end };
  return rows;
}

/** The HSP as blocks of `lineLength` columns, which must be a positive integer. */
export function splitAlignment(hsp: Hsp, lineLength: number): readonly AlignmentBlock[] {
  const query = splitRows(hsp.querySeq, hsp.queryStart, hsp.queryEnd, lineLength);
  const subject = splitRows(hsp.subjectSeq, hsp.subjectStart, hsp.subjectEnd, lineLength);
  return query.map((row, i) => ({
    query: row,
    midline: hsp.midline.slice(i * lineLength, (i + 1) * lineLength),
    subject: subject[i]!,
  }));
}

const residueStyles = new Map<string, CSSProperties | undefined>();

/**
 * The colours of a residue, worked out once per character: an alignment has thousands of residues
 * and only a few dozen different ones. Both are set inline, so that residues are legible whatever
 * the theme.
 */
function residueStyle(char: string): CSSProperties | undefined {
  if (!residueStyles.has(char)) {
    const color = residueColor(char);
    residueStyles.set(
      char,
      color === NO_COLOR ? undefined : { backgroundColor: color, color: residueTextColor(char) },
    );
  }
  return residueStyles.get(char);
}

/** One span per residue, coloured if the residue is known; gaps are left as text. */
function residues(sequence: string) {
  return Array.from(sequence, (char, i) => {
    if (char === '-') return char;
    return (
      <span key={i} style={residueStyle(char)}>
        {char}
      </span>
    );
  });
}

/** Memoized, so that paging controls and exporting do not redraw thousands of residues. */
const Blocks = memo(function Blocks({ blocks }: { blocks: readonly AlignmentBlock[] }) {
  const width = blocks
    .flatMap(({ query, subject }) => [query.start, query.end, subject.start, subject.end])
    .reduce<number>((widest, value) => Math.max(widest, String(value ?? '').length), 0);
  const prefix = (label: string, start?: number) =>
    `${label.padEnd(7)} ${String(start ?? '').padStart(width)} `;
  const suffix = (end?: number) => (end === undefined ? '' : ` ${end}`);

  return blocks.map(({ query, midline, subject }, i) => (
    <pre key={i}>
      {prefix('Query', query.start)}
      {residues(query.sequence)}
      {`${suffix(query.end)}\n`}
      {`${prefix('')}${midline}\n`}
      {prefix('Subject', subject.start)}
      {residues(subject.sequence)}
      {suffix(subject.end)}
    </pre>
  ));
});

/**
 * The current HSP of the selected hit, residue by residue, with its statistics and paging between
 * HSPs. Renders nothing until a report is ready.
 */
export function SingleAlignment({
  className,
  lineLength = DEFAULT_LINE_LENGTH,
}: {
  className?: string;
  /** Alignment columns per line; an integer of at least 10. */
  lineLength?: number;
}) {
  const { query, hit, hsp, hspIndex, pageHsp } = useBlastSelection();
  const { exportImage, error, busy } = useExport();
  const content = useRef<HTMLDivElement>(null);
  const width =
    Number.isInteger(lineLength) && lineLength >= MIN_LINE_LENGTH
      ? lineLength
      : DEFAULT_LINE_LENGTH;
  const blocks = useMemo(() => (hsp ? splitAlignment(hsp, width) : []), [hsp, width]);
  if (!query) return null;

  const classes = ['blaster-alignment', className].filter(Boolean).join(' ');
  if (!hit || !hsp) {
    return (
      <div className={classes}>
        <p>Select an alignment to show it here</p>
      </div>
    );
  }

  const name = hit.description || hit.id || 'hit';
  const fileName = name
    .trim()
    .split(/\s+/)[0]!
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .slice(0, MAX_FILE_STEM);
  // At either end a button is only marked as disabled: the attribute would drop keyboard focus.
  const atFirst = hspIndex === 0;
  const atLast = hspIndex === hit.hsps.length - 1;
  const share = (count: number, percent: number) => `${count}/${hsp.alignLength} (${percent}%)`;
  const matches = (count: number) => share(count, matchPercent(count, hsp.alignLength));
  const gapPercent = Math.round((100 * hsp.gaps) / hsp.alignLength);

  return (
    <section className={classes} aria-label={`Alignment of ${name}`}>
      <div className="blaster-toolbar">
        {hit.hsps.length > 1 && (
          <div className="blaster-alignment-paging">
            <button
              type="button"
              className="blaster-button"
              aria-disabled={atFirst || undefined}
              onClick={() => {
                if (!atFirst) pageHsp(-1);
              }}
            >
              Previous HSP
            </button>
            <span aria-live="polite">{`HSP ${hspIndex + 1} of ${hit.hsps.length}`}</span>
            <button
              type="button"
              className="blaster-button"
              aria-disabled={atLast || undefined}
              onClick={() => {
                if (!atLast) pageHsp(1);
              }}
            >
              Next HSP
            </button>
          </div>
        )}
        <ExportButtons
          formats={['png', 'jpeg']}
          disabled={busy}
          error={error}
          onExport={(format) =>
            void exportImage(content.current, `${fileName}-alignment`, format)
          }
        />
      </div>

      {/* Focusable, so that it can be scrolled from the keyboard. */}
      <div className="blaster-alignment-scroll" tabIndex={0}>
        {/* What is exported: it must not scroll, so scrolling is left to the wrapper. */}
        <div ref={content} className="blaster-alignment-content">
          <h3>{name}</h3>
          <p className="blaster-alignment-stats">
            {`Score ${formatScore(hsp.score)}, E value ${formatEValue(hsp.eValue)}, ` +
              `Identities ${matches(hsp.identities)}, ` +
              `Positives ${matches(hsp.positives)}, Gaps ${share(hsp.gaps, gapPercent)}`}
          </p>
          <Blocks blocks={blocks} />
        </div>
      </div>
    </section>
  );
}
