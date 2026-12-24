# BlasterJS React rewrite — design

- **Status:** design validated, implementation not started
- **Date:** 2026-12-24
- **Upstream reference:** [sing-group/biojs-vis-blasterjs](https://github.com/sing-group/biojs-vis-blasterjs) v1.1.3

## 1. Understanding summary

- **What:** a React rewrite of BlasterJS, delivered as an npm component library written in strict
  TypeScript with `react >=18` as a peer dependency, structured as a hexagonal (ports and adapters)
  architecture.
- **Why:** upstream is a single ~1,570-line file that mixes parsing, domain logic, state and DOM
  construction, and requires Bootstrap 3 plus a vendored html2canvas. The goal is a maintainable,
  testable library that embeds cleanly in modern React applications.
- **Who:** React developers embedding a BLAST result viewer in bioinformatics applications. End
  users are scientists reading alignments.
- **Scope:** feature parity with upstream plus a modernized UX.
  - Input: BLAST text (`-outfmt 0`) and XML (`-outfmt 5`), supplied as a `File` or a string.
  - Views: alignments graphic, alignments table, single alignment (HSP paging, residue coloring).
  - Controls: query selector, score / e-value coloring toggle, color / grayscale toggle.
  - Export: PNG and JPEG per view, CSV for the table. Hit-selection callback.
- **Packaging:** one package with two entry points: `pkg/core` (no React, runs in Node) and `pkg`
  (React). An all-in-one `<BlastViewer>` plus a provider and the three views exported separately.
- **Constraints:** self-contained scoped CSS themed with CSS variables and no CSS framework; a
  single DOM-to-image dependency hidden behind an outbound port, lazy-loaded and swappable;
  GPL-3.0 with credit to the SING group and the PLoS ONE paper; upstream source used as the
  behavioral reference.

### Non-goals

- A standalone viewer application.
- Running BLAST or calling NCBI or any other remote service.
- Other BLAST output formats (tabular, JSON, ASN.1).
- New analysis features beyond upstream.
- Inputs larger than about 5 MB.
- Server-side rendering of the views.
- Drop-in compatibility with the upstream constructor API.

## 2. Assumptions

1. **Performance:** inputs up to ~5 MB and ~500 hits per query. Parsing is synchronous on the main
   thread with a target under 200 ms. No Web Worker, no virtualization.
2. **Security and privacy:** everything runs client-side with zero network calls; file content
   never leaves the browser. BLAST strings are rendered as React text nodes, never as HTML.
3. **Reliability:** malformed input produces a typed error from the core, shown as an error state
   and passed to `onError`. The library does not crash the host application.
4. **Accessibility:** keyboard-operable controls, a semantic table, color never the only signal.
   WCAG AA is the aim.
5. **Browsers:** evergreen only (last two versions of Chrome, Firefox, Safari, Edge). ESM output
   with type definitions; no UMD build.
6. **SSR:** the package is import-safe in SSR frameworks (no `window` access at module load); views
   render on the client.
7. **Tooling:** Vite library mode, Vitest, Testing Library, and a development-only demo page.
8. **Testing:** upstream behavior is pinned with characterization tests on real BLAST fixtures
   before logic is ported.
9. **Maintenance:** single maintainer, semantic versioning, published to public npm.
10. **"Modernized UX" means:** SVG graphic, sortable table, responsive width, light and dark themes
    through CSS variables. Nothing beyond that.

## 3. Open questions

- Package name and npm scope.
- Source of BLAST fixture files: real samples from the maintainer, or public / generated ones.
- Publish target: public npm is assumed; confirm before first release.

None of these block implementation of the core.

## 4. Architecture

Functional hexagon: the domain and application layers are plain types and functions, ports are
TypeScript interfaces, and adapters sit at the edges.

```text
src/
  core/                      entry "pkg/core" — no React, no DOM
    domain/
      model.ts               BlastReport, Query, Hit, Hsp (readonly types)
      coverage.ts            queryCover, mergeOverlappingRanges
      scoring.ts             scoreBucket, eValueBucket
      residues.ts            residueColor
      errors.ts              BlastError and subclasses
    application/
      ports.ts               BlastParser, ImageExporter, FileSaver
      loadReport.ts          use case
      exportView.ts          use case
      exportTableCsv.ts      use case
      viewState.ts           pure reducer and selectors
    parsers/                 outbound adapters, pure string -> domain
      textParser.ts          -outfmt 0
      xmlParser.ts           -outfmt 5
      detectFormat.ts
    index.ts
  react/                     entry "pkg"
    adapters/
      htmlToImageExporter.ts lazy import of the dependency
      browserFileSaver.ts
    composition/
      createBlastServices.ts composition root
      BlastProvider.tsx
    components/              BlastViewer, QuerySelector, AlignmentsGraphic,
                             AlignmentsTable, SingleAlignment, controls
    hooks/                   useBlastReport, useBlastSelection
    styles/blaster.css
    index.ts
```

### Dependency rules (inward only)

- `domain` imports nothing.
- `application` imports `domain` only.
- `parsers` import `domain` and `application/ports`.
- `react/*` imports `core` only through `core/index.ts`.
- `core` never imports `react/`, the `react` package, `window` or `document`.

### Enforcement

- ESLint `no-restricted-imports` zones for the rules above.
- `core` is compiled with a tsconfig that omits the `DOM` lib, so DOM use in the core is a compile
  error.
- A test imports `pkg/core` in a plain Node environment.

### Placement notes

- Parsers live under `core` because they are pure string functions with no browser API (the XML
  parser is string-based and does not use `DOMParser`). They remain adapters behind the
  `BlastParser` port: the use case receives the parser list by injection.
- Browser-only adapters (image rendering, download) live under `react/adapters`.
- Reading a `File` into a string is input-protocol mapping and belongs to the inbound adapter
  (the provider); there is no `TextSource` port.

## 5. Core

### Domain model

```ts
type BlastReport = { queries: readonly Query[] }
type Query = { id: string; description: string; length: number; hits: readonly Hit[] }
type Hit   = { id: string; description: string; length: number; hsps: readonly Hsp[] }
type Hsp   = {
  score: number; eValue: number; identities: number; positives: number;
  gaps: number; alignLength: number;
  queryStart: number; queryEnd: number; subjectStart: number; subjectEnd: number;
  querySeq: string; midline: string; subjectSeq: string
}
```

The exact `Hsp` field set is pinned against upstream output during characterization testing.

### Domain functions

Derived values are computed, never stored.

- `summarizeHit(hit, queryLength)` returns max score, total score, query cover %, best e-value and
  identity %.
- `mergeOverlappingRanges`, `scoreBucket`, `eValueBucket`, `residueColor` (per residue letter,
  as upstream).

### Ports

```ts
interface BlastParser {
  format: 'text' | 'xml'
  canParse(text: string): boolean
  parse(text: string): BlastReport
}
interface ImageExporter<T> {
  render(target: T, format: 'png' | 'jpeg'): Promise<Uint8Array>
}
interface FileSaver {
  save(file: { name: string; mimeType: string; data: Uint8Array | string }): Promise<void>
}
```

`ImageExporter` is generic over its target so the core never names `HTMLElement`.

### Use cases

Plain functions; ports are passed as the last argument.

- `loadReport(text, { parsers })` returns a `BlastReport`. It picks the first parser whose
  `canParse` accepts the text and throws `UnsupportedFormatError` or `BlastParseError`.
- `exportTableCsv(query, { fileSaver })` builds CSV from `summarizeHit` rows.
- `exportView(target, { name, format }, { imageExporter, fileSaver })`.

### View state

```ts
type ViewState = {
  queryIndex: number; hitIndex: number | null; hspIndex: number;
  colorBy: 'score' | 'evalue'; palette: 'color' | 'grayscale'
}
```

Actions: `reportLoaded`, `querySelected`, `hitSelected`, `hspPaged`, `colorByToggled`,
`paletteToggled`. Reducer invariants: a query change resets hit and HSP; a hit change resets the
HSP; the HSP index is clamped.

### Public `pkg/core` API

Types, domain functions, `loadReport`, both parsers and the error classes. The reducer and export
use cases stay internal until there is a concrete need.

## 6. React layer

### Composition root

```ts
createBlastServices(overrides?: Partial<{
  parsers: BlastParser[]
  imageExporter: ImageExporter<HTMLElement>
  fileSaver: FileSaver
}>): BlastServices
```

Defaults: text and XML parsers, `htmlToImageExporter` (dynamic `import()` on first export) and
`browserFileSaver`. It returns use cases already bound to their ports; components never see
adapters. This is the only place concrete adapters are bound.

### Public components

```tsx
<BlastViewer source={string | File} onHitSelect? onError? services? />

<BlastProvider source services? onHitSelect? onError?>
  <QuerySelector />
  <AlignmentsGraphic />
  <AlignmentsTable />
  <SingleAlignment />
</BlastProvider>
```

- `<BlastViewer>` is the provider plus a default layout of the parts.
- The library owns no file input. The consumer passes a `File` or a string; this replaces the
  upstream "input element id" option.
- `onHitSelect(hit, query)` replaces the upstream `callback` option.

### Public hooks

- `useBlastReport()` returns `{ status: 'idle' | 'loading' | 'ready' | 'error', report, error }`.
- `useBlastSelection()` returns the view state and action dispatchers.

### Data flow

1. The `source` prop changes; the provider reads a `File` to text and calls
   `services.loadReport(text)`.
2. The result is dispatched as `reportLoaded`; reducer state is held in context.
3. Views read context and derive display data with domain functions inside `useMemo`.
4. User actions dispatch to the reducer and re-render. Flow is one-way.
5. Export buttons call `services.exportView(ref.current, ...)`, which goes through the ports to the
   adapters.

A stale-load guard ignores the result of a previous `source` that finishes after a newer one.

### Views

- **AlignmentsGraphic:** SVG with color legend, query bar, scale ticks, one row per hit and HSP
  segments. Hover shows description, score and e-value; click selects the hit. Toggles for
  color-by and palette. PNG / JPEG export.
- **AlignmentsTable:** semantic `<table>` with sortable columns; row click selects the hit.
  CSV / PNG / JPEG export.
- **SingleAlignment:** the selected hit's HSP with residues colored per letter, wrapped in
  fixed-width lines, previous / next HSP. PNG / JPEG export.

### Styling

One stylesheet, `blaster.css`, with `blaster-` prefixed classes and `--blaster-*` variables for
theming. Consumers import `pkg/styles.css` once.

## 7. Error handling

| Source | Error | UI result |
|---|---|---|
| No parser accepts the text | `UnsupportedFormatError` | error state: not BLAST text or XML output |
| Parser accepts, structure is broken | `BlastParseError` (format, line / offset when known) | error state with message |
| `File` read fails | `BlastLoadError` (wrapped in the inbound adapter) | error state |
| Image library fails or fails to load | `ExportError` (from the adapter) | inline message at the export button; view stays usable |

- All errors extend one `BlastError` base class.
- Every error is also passed to `onError`. The library never throws during render, so consumers do
  not need an error boundary.
- Adapters catch third-party errors and rethrow them as `BlastError`; no `html-to-image` error type
  leaks out.

## 8. Edge cases

| Case | Behavior |
|---|---|
| Empty or whitespace `source` | `idle` state with a placeholder; no error |
| Valid report with zero queries | `BlastParseError` |
| Query with zero hits | valid; views show an empty state and exports are disabled |
| Multiple queries | selector shown; hidden when there is only one |
| Hit with many HSPs | graphic draws merged non-overlapping segments; paging in the single view |
| Reverse-strand HSP (start > end) | ranges normalized for drawing and cover; original coordinates shown in the single view |
| E-values such as `0.0`, `1e-180`, `e-100` | parsed to a number; `0` buckets as best |
| Query length 0 or missing | `BlastParseError` (prevents divide-by-zero in cover and scale) |
| Very long description | CSS ellipsis; full text in `title` and in CSV |
| CSV fields with comma, quote or newline | RFC 4180 quoting |
| `source` changes during a load | stale result dropped |
| Hit selected, then query changes | selection reset by the reducer |
| Windows line endings, BOM | normalized before parsing |
| Text file with several concatenated reports | all queries collected |

### Security

- All BLAST strings are rendered as React text. `dangerouslySetInnerHTML` is not used.
- CSV cells starting with `=`, `+`, `-` or `@` are prefixed with `'` to block spreadsheet formula
  injection.

## 9. Testing strategy

| Layer | Kind | What |
|---|---|---|
| Domain | pure unit, no mocks | cover %, range merge, buckets, residue class, `summarizeHit` |
| Parsers | characterization | real fixtures (text and XML; blastn, blastp, blastx; several BLAST+ versions) snapshotted as `BlastReport`. Text and XML of the same run must agree on shared fields |
| Parser contract | shared suite | run against every `BlastParser`: `canParse` exclusivity, empty input, zero hits, error types |
| Use cases | unit with in-memory fakes | parser selection and errors; CSV content and quoting; `exportView` calls exporter then saver |
| Reducer | pure unit | every action and invariant |
| React | Testing Library with fake services | load, render, select hit, page HSP, toggles; error and empty states; callbacks |
| Browser adapters | Vitest browser mode | `html-to-image` yields non-empty PNG / JPEG; download triggered |
| Accessibility | axe in component tests | no violations on the three views |

**Parity check:** upstream `lib/index.js` is run once in jsdom against the same fixtures and its
table values (scores, cover, e-value, identity) captured as golden JSON. The new core must match.
Every intended deviation is recorded in this document.

## 10. Build and packaging

- Vite library mode, ESM only, `.d.ts` emitted.
- `exports`: `"."` (React), `"./core"`, `"./styles.css"`.
- `peerDependencies`: `react` and `react-dom` >=18. `dependencies`: `html-to-image` only.
- `sideEffects: ["*.css"]` so tree-shaking works.
- Demo page under `demo/`, not published.
- License: GPL-3.0, with attribution to the SING group and the citation
  Blanco-Míguez A, Fdez-Riverola F, Sánchez B, Lourenço A (2018), PLoS ONE 13(10): e0205286.
- CI: typecheck, lint (including import zones), unit and component tests, browser tests, build,
  `publint` and `attw` on the package output.

## 11. Risks

1. **Parser fragility across BLAST+ versions.** The upstream text parser relies on string
   splitting. Mitigation: fixtures from several versions and programs; failures surface as
   `BlastParseError`, never as silently wrong data.
2. **`html-to-image` fidelity on SVG and web fonts.** Mitigation: browser tests; the port allows
   the exporter to be swapped.
3. **Upstream quirks baked into golden values.** Some may be upstream bugs. Mitigation: each
   mismatch is reviewed and the decision recorded, not copied blindly.

## 12. Decision log

| # | Decision | Alternatives considered | Why |
|---|---|---|---|
| 1 | npm component library | standalone app; library + app; internal module | reuse in other applications is the goal |
| 2 | Parity + modernized UX | strict parity; core subset first; parity + new features | same capability with low-cost UX improvements |
| 3 | TypeScript strict, React >=18 | React 19 only; JavaScript + JSDoc | ports become enforced interfaces; wide compatibility |
| 4 | Self-contained CSS with variables | headless + theme; Tailwind; Bootstrap 5 | no CSS requirement on consumers |
| 5 | One package, `pkg/core` and `pkg` entries | React-only; two packages in a monorepo | enforced boundary without monorepo overhead |
| 6 | `<BlastViewer>` plus provider and three views | all-in-one only; parts only | simple default with layout freedom |
| 7 | One DOM-to-image dependency behind a port, lazy-loaded | zero runtime deps; no built-in exporter | parity at low cost; swappable |
| 8 | GPL-3.0, port from upstream | permissive license via independent implementation | derivative work; no legal risk |
| 9 | Inputs up to ~5 MB, sync parse, no virtualization | Web Worker; streaming parse | matches real use; YAGNI |
| 10 | Functional hexagon | class-based strict hexagon; headless store core | least ceremony for ~3 use cases; reducer keeps a later store wrapper cheap |
| 11 | Parsers in `core` as adapters behind `BlastParser` | parsers in the React layer; `DOMParser`-based XML parsing | pure string functions; core usable in Node |
| 12 | No `TextSource` port; `File` reading in the inbound adapter | port for reading input | input-protocol mapping is the inbound adapter's job; one less port |
| 13 | `ImageExporter<T>` generic over target | port typed to `HTMLElement` | keeps DOM types out of the core |
| 14 | Library owns no file input; `source` prop is `string | File` | upstream-style input element id | idiomatic React; consumer controls the UI |
| 15 | Typed `BlastError` hierarchy, never throw in render, `onError` prop | error boundary required from consumer | host application stays stable |
| 16 | Boundary enforced by ESLint zones and a DOM-less tsconfig | convention only | machine-checked architecture |
| 17 | Characterization and golden-value parity tests before porting | port first, test after | preserves behavior; exposes upstream quirks deliberately |
| 18 | Selection by `hitIndex`, not hit id | select by id (upstream uses first word of description) | the same subject id can occur twice in one query |
| 19 | Per-letter residue colors copied from upstream | coloring by residue class | parity with upstream |
| 20 | CSV uses the table's six columns, comma-separated, RFC 4180 | upstream CSV (`; `-separated, first-HSP columns, unquoted) | CSV matches what the table shows and opens correctly; intended deviation |
| 21 | Max score / e-value taken over all HSPs; query cover keeps upstream arithmetic | read first HSP only; recompute cover exactly | robust to HSP order while keeping table parity |
