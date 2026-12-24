import { describe, expect, it } from 'vitest';

// Declared locally because the core tsconfig omits the DOM lib.
declare const window: unknown;

describe('core architecture', () => {
  it('runs without a DOM', () => {
    expect(typeof window).toBe('undefined');
  });

  it('can be imported in plain Node', async () => {
    await expect(import('./index')).resolves.toBeDefined();
  });
});
