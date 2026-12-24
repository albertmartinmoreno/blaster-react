// @vitest-environment node
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { read } from '../../core/parsers/testSupport';
import { BlastViewer } from './BlastViewer';

describe('BlastViewer on a server', () => {
  it('renders the loading or idle markup without a browser', () => {
    expect(typeof window).toBe('undefined');
    const source = read('generated/blastp-two-queries.xml');

    const loading = renderToString(<BlastViewer source={source} />);
    const idle = renderToString(<BlastViewer />);

    expect(loading).toContain('class="blaster-root"');
    expect(loading).toContain('Loading…');
    expect(loading).not.toContain('<table');
    expect(idle).toContain('Load a BLAST text or XML result');
  });
});
