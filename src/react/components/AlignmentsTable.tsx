import { memo, useMemo, useRef, useState } from 'react';
import {
  formatEValue,
  formatPercent,
  formatScore,
  formatTotalScore,
  summarizeHit,
  type HitSummary,
  type Query,
} from '../../core/index';
import { useBlastSelection } from '../hooks/useBlastSelection';
import { useExport } from '../hooks/useExport';
import { ExportButtons } from './ExportButtons';

const COLUMNS = [
  { key: 'description', label: 'Description' },
  { key: 'maxScore', label: 'Max score' },
  { key: 'totalScore', label: 'Total score' },
  { key: 'queryCover', label: 'Query cover' },
  { key: 'eValue', label: 'E value' },
  { key: 'identityPercent', label: 'Identities' },
] as const;

type Sort = {
  readonly key: (typeof COLUMNS)[number]['key'];
  readonly direction: 'ascending' | 'descending';
};

type Row = {
  /** Position of the hit in the query, which is what selects it. */
  readonly index: number;
  readonly name: string;
  readonly summary: HitSummary;
};

const collator = new Intl.Collator(undefined, { sensitivity: 'accent' });

/** A new array; ties keep their order in both directions. */
function sortRows(rows: readonly Row[], sort: Sort | null): readonly Row[] {
  if (!sort) return rows;
  const { key, direction } = sort;
  const sign = direction === 'ascending' ? 1 : -1;
  return [...rows].sort(
    (a, b) =>
      sign *
      (key === 'description'
        ? collator.compare(a.name, b.name)
        : a.summary[key] - b.summary[key]),
  );
}

/** The sort of the current query: it is dropped as soon as another query is shown. */
function useSort(query: Query | null) {
  const [state, setState] = useState<{ query: Query | null; sort: Sort | null }>({
    query,
    sort: null,
  });
  if (state.query !== query) setState({ query, sort: null });
  const sort = state.query === query ? state.sort : null;
  const sortBy = (key: Sort['key']) => {
    const ascending = sort?.key === key && sort.direction === 'ascending';
    setState({ query, sort: { key, direction: ascending ? 'descending' : 'ascending' } });
  };
  return [sort, sortBy] as const;
}

type HitRowProps = Row & { selected: boolean; onSelect: (index: number) => void };

/** Memoized, so that selecting redraws only the rows concerned. */
const HitRow = memo(function HitRow({ index, name, summary, selected, onSelect }: HitRowProps) {
  return (
    <tr aria-selected={selected ? 'true' : undefined}>
      <td className="blaster-table-description">
        <button
          type="button"
          title={name}
          aria-current={selected ? 'true' : undefined}
          onClick={() => onSelect(index)}
        >
          {name}
        </button>
      </td>
      <td>{formatScore(summary.maxScore)}</td>
      <td>{formatTotalScore(summary.totalScore)}</td>
      <td>{formatPercent(summary.queryCover)}</td>
      <td>{formatEValue(summary.eValue)}</td>
      <td>{formatPercent(summary.identityPercent)}</td>
    </tr>
  );
});

/**
 * The hits of the selected query with their scores, sortable by any column. Selecting a description
 * selects the hit. Renders nothing until a report is ready.
 */
export function AlignmentsTable({ className }: { className?: string }) {
  const { query, hitIndex, selectHit } = useBlastSelection();
  const { exportImage, exportCsv, error, busy } = useExport();
  const content = useRef<HTMLDivElement>(null);
  const [sort, sortBy] = useSort(query);
  const rows = useMemo(
    () =>
      (query?.hits ?? []).map((hit, index) => ({
        index,
        name: hit.description || hit.id,
        summary: summarizeHit(hit, query!.length),
      })),
    [query],
  );
  const sorted = useMemo(() => sortRows(rows, sort), [rows, sort]);
  if (!query) return null;

  return (
    <div className={['blaster-table', className].filter(Boolean).join(' ')}>
      <div className="blaster-toolbar">
        <ExportButtons
          formats={['csv', 'png', 'jpeg']}
          disabled={busy || rows.length === 0}
          error={error}
          onExport={(format) =>
            void (format === 'csv'
              ? exportCsv()
              : exportImage(content.current, 'alignments-table', format))
          }
        />
      </div>

      <div className="blaster-table-scroll">
        {/* What is exported: it must not scroll, so scrolling is left to the wrapper. */}
        <div ref={content} className="blaster-table-content">
          <table>
            <thead>
              <tr>
                {COLUMNS.map(({ key, label }) => (
                  <th
                    key={key}
                    scope="col"
                    aria-sort={sort?.key === key ? sort.direction : undefined}
                  >
                    <button type="button" onClick={() => sortBy(key)}>
                      {label}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((row) => (
                <HitRow
                  key={row.index}
                  {...row}
                  selected={row.index === hitIndex}
                  onSelect={selectHit}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {rows.length === 0 && <p className="blaster-table-empty">No hits found</p>}
    </div>
  );
}
