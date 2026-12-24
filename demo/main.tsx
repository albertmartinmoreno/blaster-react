/** Development page, run with `npm run dev`. It is not part of the package. */
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BlastViewer } from '../src/react/index';
import '../src/react/styles/blaster.css';

const samples = Object.entries(
  import.meta.glob<string>('../fixtures/generated/*.{txt,xml}', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
).map(([path, text]) => ({ name: path.slice(path.lastIndexOf('/') + 1), text }));

const THEMES = ['auto', 'light', 'dark'] as const;

function Demo() {
  const [source, setSource] = useState<string | File | null>(null);
  const [pasted, setPasted] = useState('');
  const [theme, setTheme] = useState<(typeof THEMES)[number]>('auto');
  const [log, setLog] = useState<readonly string[]>([]);
  const record = (entry: string) => setLog((entries) => [...entries, entry]);

  // So that the page around the viewer follows the switch too.
  useEffect(() => {
    document.documentElement.style.colorScheme = theme === 'auto' ? '' : theme;
  }, [theme]);

  return (
    <>
      <h1>blaster-react demo</h1>
      <fieldset>
        <legend>Theme</legend>
        {THEMES.map((option) => (
          <label key={option}>
            <input
              type="radio"
              name="theme"
              checked={theme === option}
              onChange={() => setTheme(option)}
            />
            {option}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Load sample</legend>
        {samples.map(({ name, text }) => (
          <button key={name} type="button" onClick={() => setSource(text)}>
            {name}
          </button>
        ))}
      </fieldset>
      <p>
        <label>
          Open a result file{' '}
          <input type="file" onChange={(event) => setSource(event.target.files?.[0] ?? null)} />
        </label>
      </p>
      <label>
        Or paste BLAST output
        <textarea rows={5} value={pasted} onChange={(event) => setPasted(event.target.value)} />
      </label>
      <p>
        <button type="button" onClick={() => setSource(pasted)}>
          Render
        </button>
      </p>

      <BlastViewer
        source={source}
        theme={theme === 'auto' ? undefined : theme}
        onHitSelect={(hit, query) =>
          record(`onHitSelect: ${hit.id} (query ${query.description || query.id})`)
        }
        onError={(error) => record(`onError: ${error.name}: ${error.message}`)}
      />

      <h2>Callback log</h2>
      <ol>
        {log.map((entry, index) => (
          <li key={index}>{entry}</li>
        ))}
      </ol>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
