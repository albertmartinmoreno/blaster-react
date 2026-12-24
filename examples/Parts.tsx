import {
  AlignmentsGraphic,
  AlignmentsTable,
  BlastProvider,
  QuerySelector,
  SingleAlignment,
  useBlastReport,
  useBlastSelection,
} from 'blaster-react';
import 'blaster-react/styles.css';

function Summary() {
  const { status, error } = useBlastReport();
  const { query, hit } = useBlastSelection();

  if (status === 'error') return <p role="alert">{error?.message}</p>;
  if (!query) return <p role="status">{status}</p>;
  return (
    <p>
      {query.hits.length} hits{hit && `, showing ${hit.id}`}
    </p>
  );
}

export function Parts({ report }: { report: string | File }) {
  return (
    <BlastProvider source={report}>
      {/* The class that gives the parts the theme of the viewer. */}
      <div className="blaster-root">
        <Summary />
        <QuerySelector />
        <AlignmentsTable />
        <SingleAlignment lineLength={80} />
        <AlignmentsGraphic />
      </div>
    </BlastProvider>
  );
}
