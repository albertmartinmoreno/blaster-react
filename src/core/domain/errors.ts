export class BlastError extends Error {
  readonly code: string;

  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'BlastError';
    this.code = code;
  }
}

export class UnsupportedFormatError extends BlastError {
  constructor(message: string, options?: ErrorOptions) {
    super('unsupported-format', message, options);
    this.name = 'UnsupportedFormatError';
  }
}

export class BlastParseError extends BlastError {
  readonly format: 'text' | 'xml';
  readonly line?: number;

  constructor(message: string, format: 'text' | 'xml', line?: number, options?: ErrorOptions) {
    super('parse', message, options);
    this.name = 'BlastParseError';
    this.format = format;
    this.line = line;
  }
}

export class BlastLoadError extends BlastError {
  constructor(message: string, options?: ErrorOptions) {
    super('load', message, options);
    this.name = 'BlastLoadError';
  }
}

export class ExportError extends BlastError {
  constructor(message: string, options?: ErrorOptions) {
    super('export', message, options);
    this.name = 'ExportError';
  }
}
