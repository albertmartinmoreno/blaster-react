import { describe, expect, it } from 'vitest';
import {
  BlastError,
  BlastLoadError,
  BlastParseError,
  ExportError,
  UnsupportedFormatError,
} from './errors';

describe('BlastError subclasses', () => {
  it.each([
    [UnsupportedFormatError, new UnsupportedFormatError('m'), 'unsupported-format'],
    [BlastParseError, new BlastParseError('m', 'text'), 'parse'],
    [BlastLoadError, new BlastLoadError('m'), 'load'],
    [ExportError, new ExportError('m'), 'export'],
  ])('%o carries its name and code', (type, error, code) => {
    expect(error).toBeInstanceOf(type);
    expect(error).toBeInstanceOf(BlastError);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe(type.name);
    expect(error.code).toBe(code);
  });

  it('records where parsing failed', () => {
    const error = new BlastParseError('m', 'xml', 12);
    expect(error.format).toBe('xml');
    expect(error.line).toBe(12);
  });
});
