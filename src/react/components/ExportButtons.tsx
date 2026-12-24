import type { ExportError } from '../../core/index';

const LABELS = { png: 'PNG', jpeg: 'JPEG', csv: 'CSV' } as const;

type Props<F extends keyof typeof LABELS> = {
  formats: readonly F[];
  onExport: (format: F) => void;
  disabled?: boolean;
  error?: ExportError | string | null;
};

/** One button per export format, with the error of the last export beside them. */
export function ExportButtons<F extends keyof typeof LABELS>({
  formats,
  onExport,
  disabled,
  error,
}: Props<F>) {
  return (
    <div className="blaster-export">
      <div className="blaster-export-buttons" role="group" aria-label="Export">
        {formats.map((format) => (
          <button
            key={format}
            type="button"
            className="blaster-button"
            disabled={disabled}
            onClick={() => onExport(format)}
          >
            {LABELS[format]}
          </button>
        ))}
      </div>
      {error && (
        <p className="blaster-export-error" role="alert">
          {typeof error === 'string' ? error : error.message}
        </p>
      )}
    </div>
  );
}
