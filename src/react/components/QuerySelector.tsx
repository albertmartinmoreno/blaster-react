import { useBlastReport } from '../hooks/useBlastReport';
import { useBlastSelection } from '../hooks/useBlastSelection';

/** Chooses which query of the report is shown; renders nothing when there is no choice. */
export function QuerySelector({ className }: { className?: string }) {
  const { report } = useBlastReport();
  const { queryIndex, selectQuery } = useBlastSelection();
  if (!report || report.queries.length < 2) return null;

  return (
    <label className={['blaster-query-selector', className].filter(Boolean).join(' ')}>
      Query
      <select value={queryIndex} onChange={(event) => selectQuery(Number(event.target.value))}>
        {report.queries.map((query, index) => (
          <option key={index} value={index}>
            {query.description || query.id}
          </option>
        ))}
      </select>
    </label>
  );
}
