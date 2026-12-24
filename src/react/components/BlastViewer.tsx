import { useBlastReport } from '../hooks/useBlastReport';
import { BlastProvider, type BlastProviderProps } from '../composition/BlastProvider';
import { AlignmentsGraphic } from './AlignmentsGraphic';
import { AlignmentsTable } from './AlignmentsTable';
import { QuerySelector } from './QuerySelector';
import { SingleAlignment } from './SingleAlignment';
import { StatusMessage } from './StatusMessage';

export type BlastViewerProps = Omit<BlastProviderProps, 'children'> & {
  className?: string;
  /** Forces the light or the dark colours; left out, they follow the operating system. */
  theme?: 'light' | 'dark';
};

function Views() {
  const { status } = useBlastReport();
  if (status !== 'ready') return null;
  return (
    <>
      <QuerySelector />
      <section>
        <h2>Alignments</h2>
        <AlignmentsGraphic />
      </section>
      <section>
        <h2>Hits</h2>
        <AlignmentsTable />
      </section>
      <section>
        <h2>Alignment</h2>
        <SingleAlignment />
      </section>
    </>
  );
}

/** The whole viewer: a `BlastProvider` with the default layout of its parts. */
export function BlastViewer({ className, theme, ...providerProps }: BlastViewerProps) {
  return (
    <BlastProvider {...providerProps}>
      <div
        className={['blaster-root', className].filter(Boolean).join(' ')}
        data-theme={theme}
      >
        <StatusMessage />
        <Views />
      </div>
    </BlastProvider>
  );
}
