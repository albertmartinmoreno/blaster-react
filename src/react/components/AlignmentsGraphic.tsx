import { useRef, useState, type KeyboardEvent } from 'react';
import {
  BUCKET_COLORS,
  BUCKET_LABELS,
  eValueBucket,
  formatEValue,
  formatScore,
  hspQueryRange,
  mergeOverlappingRanges,
  scoreBucket,
  summarizeHit,
  type Hit,
} from '../../core/index';
import { useBlastSelection } from '../hooks/useBlastSelection';
import { useExport } from '../hooks/useExport';
import { ExportButtons } from './ExportButtons';

/** The drawing is in viewBox units: a plot of fixed width, with a margin so outlines are not cut. */
const PLOT_WIDTH = 1000;
const MARGIN = 10;
const SWATCH_WIDTH = PLOT_WIDTH / 5;
const MIN_RECT_WIDTH = 2;
const QUERY_Y = 40;
const SCALE_Y = 68;
const ROWS_Y = 80;
const ROW_HEIGHT = 18;
const BAR_HEIGHT = 10;

const HINT =
  'Hover or focus a row to see its description and scores; select it to show the alignment';

/** The first residue, then each fifth of the query. */
function scaleTicks(length: number) {
  const fifths = [1, 2, 3, 4, 5].map((i) => Math.round((length * i) / 5));
  return [...new Set([1, ...fifths])].filter((tick) => tick >= 1);
}

/** Where a range of the query is drawn; short ranges are widened so that they stay visible. */
function barGeometry(start: number, end: number, queryLength: number) {
  const width = Math.max(MIN_RECT_WIDTH, ((end - start + 1) / queryLength) * PLOT_WIDTH);
  const x = Math.min(((start - 1) / queryLength) * PLOT_WIDTH, PLOT_WIDTH - width);
  return { x, width };
}

/**
 * The hits of the selected query drawn along it, coloured by score or E value. Selecting a row
 * selects the hit. Renders nothing until a report is ready.
 */
export function AlignmentsGraphic({ className }: { className?: string }) {
  const { query, hitIndex, colorBy, palette, selectHit, toggleColorBy, togglePalette } =
    useBlastSelection();
  const { exportImage, error, busy } = useExport();
  const content = useRef<HTMLDivElement>(null);
  // Hits rather than indexes, so that a row of another query is never described.
  const [hovered, setHovered] = useState<Hit | null>(null);
  const [focused, setFocused] = useState<Hit | null>(null);
  if (!query) return null;

  const colors = BUCKET_COLORS[palette];
  const rows = query.hits.map((hit) => {
    const { maxScore, eValue } = summarizeHit(hit, query.length);
    const bucket = colorBy === 'score' ? scoreBucket(maxScore) : eValueBucket(eValue);
    return {
      hit,
      name: `${hit.description}. Score ${formatScore(maxScore)}, E value ${formatEValue(eValue)}`,
      fill: colors[bucket - 1],
      ranges: mergeOverlappingRanges(hit.hsps.map(hspQueryRange)),
    };
  });
  const described =
    rows.find((row) => row.hit === hovered) ?? rows.find((row) => row.hit === focused);
  const height = ROWS_Y + rows.length * ROW_HEIGHT;

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    selectHit(index);
  };

  return (
    <div className={['blaster-graphic', className].filter(Boolean).join(' ')}>
      <div className="blaster-toolbar">
        <button
          type="button"
          className="blaster-button"
          aria-pressed={colorBy === 'evalue'}
          onClick={toggleColorBy}
        >
          Color by: {colorBy === 'score' ? 'Score' : 'E value'}
        </button>
        <button
          type="button"
          className="blaster-button"
          aria-pressed={palette === 'grayscale'}
          onClick={togglePalette}
        >
          Palette: {palette === 'color' ? 'Color' : 'Grayscale'}
        </button>
        <ExportButtons
          formats={['png', 'jpeg']}
          disabled={busy || rows.length === 0}
          error={error}
          onExport={(format) => void exportImage(content.current, 'alignments', format)}
        />
      </div>

      <div className="blaster-graphic-scroll">
        {/* What is exported: it must not scroll, so scrolling is left to the wrapper. */}
        <div ref={content} className="blaster-graphic-content">
          <svg
            className="blaster-graphic-svg"
            viewBox={`${-MARGIN} 0 ${PLOT_WIDTH + 2 * MARGIN} ${height}`}
            width="100%"
          >
            <g data-legend="">
              {BUCKET_LABELS[colorBy].map((label, i) => (
                <g key={label}>
                  <rect
                    x={i * SWATCH_WIDTH}
                    y={4}
                    width={SWATCH_WIDTH}
                    height={BAR_HEIGHT}
                    fill={colors[i]}
                  />
                  <text x={(i + 0.5) * SWATCH_WIDTH} y={28} textAnchor="middle">
                    {label}
                  </text>
                </g>
              ))}
            </g>
            <rect
              data-query-bar=""
              x={0}
              y={QUERY_Y}
              width={PLOT_WIDTH}
              height={BAR_HEIGHT}
              fill={colors[4]}
            />
            <g data-scale="">
              {scaleTicks(query.length).map((tick) => {
                const x = tick === 1 ? 0 : (tick / query.length) * PLOT_WIDTH;
                const anchor = x === 0 ? 'start' : x === PLOT_WIDTH ? 'end' : 'middle';
                return (
                  <text key={tick} x={x} y={SCALE_Y} textAnchor={anchor}>
                    {tick}
                  </text>
                );
              })}
            </g>
            {rows.map(({ hit, name, fill, ranges }, index) => {
              const y = ROWS_Y + index * ROW_HEIGHT;
              const selected = index === hitIndex;
              return (
                <g
                  key={index}
                  data-hit-index={index}
                  className="blaster-graphic-row"
                  role="button"
                  tabIndex={0}
                  aria-label={name}
                  aria-current={selected ? 'true' : undefined}
                  onClick={() => selectHit(index)}
                  onKeyDown={(event) => onKeyDown(event, index)}
                  onMouseEnter={() => setHovered(hit)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setFocused(hit)}
                  onBlur={() => setFocused(null)}
                >
                  {/* The whole row is clickable; its outline marks the selection without colour. */}
                  <path
                    className="blaster-graphic-outline"
                    d={`M0 ${y + 1}h${PLOT_WIDTH}v${ROW_HEIGHT - 2}h${-PLOT_WIDTH}z`}
                    fill="transparent"
                    stroke={selected ? 'currentColor' : 'none'}
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                  />
                  {ranges.map(({ start, end }, rangeIndex) => (
                    <rect
                      key={rangeIndex}
                      {...barGeometry(start, end, query.length)}
                      y={y + (ROW_HEIGHT - BAR_HEIGHT) / 2}
                      height={BAR_HEIGHT}
                      fill={fill}
                    />
                  ))}
                </g>
              );
            })}
          </svg>
          {rows.length === 0 && <p className="blaster-graphic-empty">No hits found</p>}
        </div>
      </div>

      <p className="blaster-graphic-detail">{described?.name ?? HINT}</p>
    </div>
  );
}
