import { useBlastReport } from '../hooks/useBlastReport';

/** Says why there is nothing to show yet; renders nothing once the report is ready. */
export function StatusMessage() {
  const { status, error } = useBlastReport();
  if (status === 'ready') return null;
  if (status === 'error') {
    return (
      <p className="blaster-status blaster-status-error" role="alert">
        {error?.message}
      </p>
    );
  }
  return (
    <p className="blaster-status" role="status">
      {status === 'loading' ? 'Loading…' : 'Load a BLAST text or XML result to see alignments'}
    </p>
  );
}
