import {
  useEffect,
  useInsertionEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  BlastError,
  BlastLoadError,
  initialViewState,
  selectHit,
  selectHsp,
  selectQuery,
  viewReducer,
  type Hit,
  type Query,
  type ViewAction,
} from '../../core/index';
import { readSource } from '../adapters/readSource';
import { BlastContext, type BlastReportState, type BlastSelectionActions } from './BlastContext';
import { createBlastServices, type BlastServices } from './createBlastServices';

export type BlastProviderProps = {
  /** The report, as text or as a `File`. Blank or missing shows nothing. */
  source?: string | File | null;
  /** Keep the same object between renders: a new one loads the source again. */
  services?: BlastServices;
  onHitSelect?: (hit: Hit, query: Query) => void;
  onError?: (error: BlastError) => void;
  children: ReactNode;
};

/** A finished load, and what it was a load of. */
type Settled = {
  readonly source: BlastProviderProps['source'];
  readonly services: BlastServices;
  readonly error: BlastError | null;
};

const isBlank = (source: BlastProviderProps['source']) =>
  source == null || (typeof source === 'string' && source.trim() === '');

/**
 * Runs a callback of the host application. What it throws is reported and goes no further, so that
 * it cannot break a load, an export or the selection.
 */
function callConsumer(name: 'onHitSelect' | 'onError', call: () => void) {
  try {
    call();
  } catch (error) {
    console.error(`blaster-react: the ${name} callback threw`, error);
  }
}

/** The inbound adapter: turns the `source` prop into a loaded report that the hooks expose. */
export function BlastProvider({
  source,
  services: givenServices,
  onHitSelect,
  onError,
  children,
}: BlastProviderProps) {
  const [defaultServices] = useState(() => createBlastServices());
  const services = givenServices ?? defaultServices;

  // Callbacks are read through a ref, so a new identity neither reloads nor re-renders.
  const callbacks = useRef({ onHitSelect, onError });
  useInsertionEffect(() => {
    callbacks.current = { onHitSelect, onError };
  });

  // The ref is the source of truth, so that an action sees the ones made just before it.
  const viewRef = useRef(initialViewState);
  const [view, setView] = useState(initialViewState);
  const [{ dispatch, actions, notifyError }] = useState(() => {
    const dispatch = (action: ViewAction) => {
      viewRef.current = viewReducer(viewRef.current, action);
      setView(viewRef.current);
    };
    const actions: BlastSelectionActions = {
      selectQuery: (index) => dispatch({ type: 'querySelected', index }),
      selectHit: (index) => {
        dispatch({ type: 'hitSelected', index });
        const query = selectQuery(viewRef.current);
        const hit = index === null ? undefined : query?.hits[index];
        if (query && hit) {
          callConsumer('onHitSelect', () => callbacks.current.onHitSelect?.(hit, query));
        }
      },
      pageHsp: (delta) => dispatch({ type: 'hspPaged', delta }),
      toggleColorBy: () => dispatch({ type: 'colorByToggled' }),
      togglePalette: () => dispatch({ type: 'paletteToggled' }),
    };
    const notifyError = (error: BlastError) =>
      callConsumer('onError', () => callbacks.current.onError?.(error));
    return { dispatch, actions, notifyError };
  });

  const [settled, setSettled] = useState<Settled | null>(null);

  useEffect(() => {
    setSettled(null);
    dispatch({ type: 'reportCleared' });
    if (source == null || isBlank(source)) return;

    let cancelled = false;
    void (async () => {
      try {
        const text = await readSource(source);
        if (cancelled) return;
        dispatch({ type: 'reportLoaded', report: services.loadReport(text) });
        setSettled({ source, services, error: null });
      } catch (cause) {
        if (cancelled) return;
        const error =
          cause instanceof BlastError
            ? cause
            : new BlastLoadError('Could not load the report', { cause });
        setSettled({ source, services, error });
        notifyError(error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [source, services, dispatch, notifyError]);

  // Until the effect has caught up with new props, what is held belongs to the previous source.
  const current = settled?.source === source && settled?.services === services ? settled : null;
  const status: BlastReportState['status'] = isBlank(source)
    ? 'idle'
    : !current
      ? 'loading'
      : current.error
        ? 'error'
        : 'ready';
  const error = status === 'error' ? (current?.error ?? null) : null;
  const shown = useMemo(
    () => (status === 'ready' ? view : viewReducer(view, { type: 'reportCleared' })),
    [status, view],
  );

  const load = useMemo(() => ({ status, report: shown.report, error }), [status, shown, error]);
  const selection = useMemo(() => {
    const { queryIndex, hitIndex, hspIndex, colorBy, palette } = shown;
    return {
      query: selectQuery(shown),
      queryIndex,
      hit: selectHit(shown),
      hitIndex,
      hsp: selectHsp(shown),
      hspIndex,
      colorBy,
      palette,
      ...actions,
    };
  }, [shown, actions]);
  const value = useMemo(
    () => ({ load, selection, services, notifyError }),
    [load, selection, services, notifyError],
  );

  return <BlastContext.Provider value={value}>{children}</BlastContext.Provider>;
}
