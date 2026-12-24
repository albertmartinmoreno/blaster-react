import { useState } from 'react';
import { BlastViewer } from 'blaster-react';
import 'blaster-react/styles.css';

export function QuickStart() {
  const [file, setFile] = useState<File | null>(null);

  return (
    <>
      <label>
        BLAST result (text or XML){' '}
        <input type="file" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      </label>
      <BlastViewer
        source={file}
        onHitSelect={(hit, query) => console.log(query.id, hit.id)}
        onError={(error) => console.error(error.message)}
      />
    </>
  );
}
