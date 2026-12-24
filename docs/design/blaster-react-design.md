# BlasterJS React rewrite — design

- **Status:** implemented on branch `feat/react-hexagonal-rewrite`, not yet published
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

- Package name and npm scope. `blaster-react` is still provisional.
- Publish target: public npm is assumed; confirm before first release.

Settled since the first version: the BLAST fixtures are generated from synthetic sequences (§9).

## 4. Architecture

Functional hexagon: the domain and application layers are plain types and functions, ports are
TypeScript interfaces, and adapters sit at the edges.

```text
src/
  core/                      entry "pkg/core" — no React, no DOM
    domain/
      model.ts               BlastReport, Query, Hit, Hsp (readonly types)
      summary.ts             summarizeHit
      coverage.ts            queryCover, mergeOverlappingRanges
      format.ts              display formatters, shared by the table view and the CSV
      scoring.ts             scoreBucket, eValueBucket
      residues.ts            residueColor, residueTextColor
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
      normalize.ts           BOM and line ends
    public.ts                what the package publishes as "pkg/core"
    index.ts                 public.ts plus what the React layer also needs
  react/                     entry "pkg"
    adapters/
      htmlToImageExporter.ts lazy import of the dependency
      browserFileSaver.ts
      readSource.ts          File or string -> text
    composition/
      createBlastServices.ts composition root
      BlastContext.ts        context and the types the hooks return
      BlastProvider.tsx
    components/              BlastViewer, QuerySelector, AlignmentsGraphic,
                             AlignmentsTable, SingleAlignment, StatusMessage,
                             ExportButtons
    hooks/                   useBlastReport, useBlastSelection, useExport
    styles/blaster.css
    index.ts
```

Format detection is each parser's `canParse`; there is no separate detection module.

### Dependency rules (inward only)

- `domain` imports only `domain`.
- `application` imports `domain` only.
- `parsers` import `domain` and `application/ports`.
- No layer of the core imports the core entry, which reaches every layer.
- The core imports no package and no Node built-in, statically or dynamically, and uses no DOM or
  Node global.
- `react/*` imports `core` only through `core/index.ts`.
- React components and hooks do not import `react/adapters`; they use the composed services.

Test code of the core (tests and their support modules) may use Node and Vitest.

### Enforcement

- ESLint `no-restricted-imports` zones for the layer rules, including `^node:` and bare package
  imports in core sources.
- In core sources, `no-restricted-syntax` forbids dynamic `import()`, and `no-restricted-globals` and
  `no-restricted-properties` forbid browser globals, also as `globalThis.*`.
- Core sources are compiled with `tsconfig.core.json`, which has neither the `DOM` lib nor Node types
  (`types: []`), so using either is a compile error. Core tests are compiled separately, with Node
  types (`tsconfig.core-test.json`). `npm run typecheck` runs both.
- A test imports the core in a plain Node environment, and the package check does the same with the
  built `pkg/core`, without React installed.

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

- `score` is the bit score at the precision the report prints it: rounded in text, `Hsp_bit-score` in
  XML. `eValue` likewise carries each format's precision.
- Coordinates are canonical as the text report prints them, `start > end` on a negative strand or
  frame. The XML parser swaps the ones BLAST XML writes ascending to match.

### Domain functions

Derived values are computed, never stored.

- `summarizeHit(hit, queryLength)` returns max score, total score, query cover %, best e-value and
  identity %. Identity is that of the highest-scoring HSP (the first of equals), rounded as BLAST
  prints it: an imperfect match never shows 100. The single view applies the same rule to positives.
- `queryCover` truncates each merged range to a whole percentage, as upstream does, and adds them up.
  Ranges that share a residue are merged, adjacent ones are not, and the result is at most 100.
- `mergeOverlappingRanges`, `scoreBucket`, `eValueBucket`, `residueColor` (per residue letter,
  as upstream), `residueTextColor`.
- The display formatters are domain functions, so that the table and the CSV write values alike.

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
  report: BlastReport | null
  queryIndex: number; hitIndex: number | null; hspIndex: number;
  colorBy: 'score' | 'evalue'; palette: 'color' | 'grayscale'
}
```

Actions: `reportLoaded`, `reportCleared`, `querySelected`, `hitSelected`, `hspPaged` (with a delta of
1 or -1), `colorByToggled`, `paletteToggled`. Reducer invariants: a new or cleared report resets the
selection and keeps `colorBy` and `palette`; a query change resets hit and HSP; a hit change resets
the HSP. A selection that does not exist in the report, including paging past either end, is ignored:
it is not clamped, and the state is returned unchanged.

### Public `pkg/core` API

Exactly what `src/core/public.ts` exports; the package check asserts the runtime list.

- Parsing: `loadReport`, `textParser`, `xmlParser`.
- Domain functions: `summarizeHit`, `queryCover`, `hspQueryRange`, `mergeOverlappingRanges`,
  `scoreBucket`, `eValueBucket`, `residueColor`, `residueTextColor`, `formatScore`,
  `formatTotalScore`, `formatEValue`, `formatPercent`.
- Constants: `BUCKET_LABELS`, `BUCKET_COLORS`.
- Errors: `BlastError`, `UnsupportedFormatError`, `BlastParseError`, `BlastLoadError`, `ExportError`.
- Types: `BlastReport`, `Query`, `Hit`, `Hsp`, `HitSummary`, `Range`, `Bucket`, `BlastParser`,
  `ImageExporter`, `FileSaver`.

The reducer, the selectors, the export use cases and the percentage rule are internal: the React
layer reaches them through `src/core/index.ts`. Text normalization is used only by the parsers.

## 6. React layer

### Composition root

```ts
createBlastServices(overrides?: Partial<{
  parsers: readonly BlastParser[]
  imageExporter: ImageExporter<HTMLElement>
  fileSaver: FileSaver
}>): BlastServices
```

Defaults: text and XML parsers, `htmlToImageExporter` (dynamic `import()` on first export) and
`browserFileSaver`. It returns use cases already bound to their ports; components never see
adapters. This is the only place concrete adapters are bound.

### Public components

```tsx
<BlastViewer source? onHitSelect? onError? services? className? theme? />

<BlastProvider source? services? onHitSelect? onError?>
  <QuerySelector className? />
  <AlignmentsGraphic className? />
  <AlignmentsTable className? />
  <SingleAlignment className? lineLength? />
</BlastProvider>
```

- `source` is `string | File | null`, and optional; blank or missing shows a placeholder.
- `<BlastViewer>` is the provider plus a default layout of the parts. `theme` (`'light' | 'dark'`)
  forces a theme.
- `lineLength` is the number of alignment columns per line: an integer of at least 10, 60 otherwise.
- The library owns no file input. The consumer passes a `File` or a string; this replaces the
  upstream "input element id" option.
- `onHitSelect(hit, query)` replaces the upstream `callback` option.
- The types `BlastViewerProps`, `BlastProviderProps`, `BlastServices`, `BlastServiceOverrides`,
  `BlastReportState` and `BlastSelection` are exported, as is all of the public core API.

### Public hooks

- `useBlastReport()` returns `{ status: 'idle' | 'loading' | 'ready' | 'error', report, error }`.
- `useBlastSelection()` returns the view state without the report, the selected `query`, `hit` and
  `hsp` (or `null`), and action dispatchers.

### Data flow

1. The `source` prop changes; the provider reads a `File` to text and calls
   `services.loadReport(text)`.
2. The result is dispatched as `reportLoaded`; reducer state is held in context.
3. Views read context and derive display data with domain functions inside `useMemo`.
4. User actions dispatch to the reducer and re-render. Flow is one-way.
5. Export buttons call the internal `useExport` hook, which hands an inner element of the view that
   does not scroll (scrolling is left to a wrapper around it) to `services.exportView`, and so
   through the ports to the adapters.

A stale-load guard ignores the result of a previous `source` that finishes after a newer one.

### Views

- **AlignmentsGraphic:** SVG with color legend, query bar, scale ticks, one row per hit and HSP
  segments. Hover or focus shows description, score and e-value in a status line under the drawing;
  click or Enter / Space selects the hit. Toggles for color-by and palette. PNG / JPEG export.
- **AlignmentsTable:** semantic `<table>` with sortable columns; the description of a row is a
  button that selects the hit.
  CSV / PNG / JPEG export.
- **SingleAlignment:** the selected hit's HSP with residues colored per letter, wrapped in
  fixed-width lines, previous / next HSP. The paging buttons are marked with `aria-disabled` at
  either end, so that they keep keyboard focus. Residue text is black or white, whichever contrasts
  more with its background, which meets WCAG AA. PNG / JPEG export.

### Styling

One stylesheet, `blaster.css`, with `blaster-` prefixed classes. Consumers import `pkg/styles.css`
once.

The public `--blaster-*` variables are inputs of the consumer: the library never declares them, so a
value set on the viewer, a part or any ancestor applies in light and dark alike. The defaults of the
two themes are private `--_blaster-*` variables declared on `:where(.blaster-root)`, with no
specificity. The theme follows the operating system; `data-theme="light"` / `"dark"` on the root,
which the `theme` prop sets, forces one.

| Variable | What it sets |
|---|---|
| `--blaster-font` | font of the viewer |
| `--blaster-mono-font` | font of the alignment |
| `--blaster-fg` | text |
| `--blaster-bg` | background, also of exported images |
| `--blaster-muted` | secondary text |
| `--blaster-border` | borders |
| `--blaster-accent` | focus outlines |
| `--blaster-error` | error messages |
| `--blaster-row-hover` | hovered hit |
| `--blaster-radius` | corner radius |
| `--blaster-gap` | space between controls |

Two more size the graphic: `--blaster-graphic-max-height` and `--blaster-graphic-font-size`.

## 7. Error handling

| Source | Error | UI result |
|---|---|---|
| No parser accepts the text | `UnsupportedFormatError` | error state: not BLAST text or XML output |
| Parser accepts, structure is broken | `BlastParseError` (format, line / offset when known) | error state with message |
| `File` read fails | `BlastLoadError` (wrapped in the inbound adapter) | error state |
| Image library fails or fails to load | `ExportError` (from the adapter) | inline message at the export button; view stays usable |

- All errors extend one `BlastError` base class.
- Every error is also passed to `onError`. Neither bad data nor a throwing consumer callback makes
  the library throw during render or reject, so consumers do not need an error boundary. A throw from
  `onError` or `onHitSelect` is caught, reported with `console.error`, and leaves the state intact.
- Misuse does throw: a hook or a part outside `<BlastProvider>` is a programming error.
- Adapters catch third-party errors and rethrow them as `BlastError`; no `html-to-image` error type
  leaks out.
- The image exporter passes `skipFonts`, so that exporting makes no network request; web fonts are
  not embedded. A JPEG takes the background of the exported element, which comes from the theme, and
  white if it has none. A consumer's own `url()` images or `<img>` inside an exported element are
  fetched by `html-to-image`.
- The browser file saver releases the object URL a few seconds after the click, not at once, so that
  no browser loses the download.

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
| Very long description | wraps in the table, so an exported image holds all of it; also in `title` and in CSV |
| CSV fields with comma, quote or newline | RFC 4180 quoting |
| `source` changes during a load | stale result dropped |
| Hit selected, then query changes | selection reset by the reducer |
| Windows line endings, BOM | normalized before parsing |
| Several concatenated reports, text or XML | all queries collected |
| Text title that wraps before `>`, as titles of merged entries do | the line continues the title. A hit starts at a `>` line after the query's `Length=`, and further `>` lines before its own `Length=` belong to it; a `>` line after a blank one never continues a definition |
| XML `<Iteration>` without `<Iteration_hits>` (optional in the DTD) | a query with zero hits; with a `<Hit>` element present, `BlastParseError` |
| Text query id or word longer than the line | BLAST+ cuts it (after a comma, after a hyphen or at 68 characters); the parts are joined without a space. A space-free line of exactly 68 characters is read as cut, although it may have ended at a space. `>` lines are only wrapped after spaces |
| XML of a `-parse_deflines` search: the query id is in `<Iteration_query-ID>` | an id other than `Query_N` names the query, followed by the definition; `unnamed protein product` and `No definition line` count as none. The ids of merged definitions stay as written, as on the text `Query=` line |
| Grayscale palette in a dark theme | the shades come from theme variables, reversed in dark so that the strongest matches contrast most; outside `.blaster-root`, the light ones |
| BLAST XML2 (`<BlastOutput2>`) | `UnsupportedFormatError` |
| Negative or non-finite score or e-value; identities, positives or gaps negative, fractional or above the alignment length; XML counts or coordinates that are not plain integers | `BlastParseError` |
| Text `Positives` / `Gaps` field | absent: falls back (identities / 0); present but malformed: `BlastParseError` |

### Security

- All BLAST strings are rendered as React text. `dangerouslySetInnerHTML` is not used.
- CSV cells starting with `=`, `+`, `-`, `@`, tab, CR or LF are prefixed with `'` to block
  spreadsheet formula injection.

## 9. Testing strategy

| Layer | Kind | What |
|---|---|---|
| Domain | pure unit, no mocks | cover %, range merge, buckets, residue class, `summarizeHit` |
| Parsers | characterization | BLAST+ 2.17.0 reports over synthetic sequences (text and XML; blastn, blastp, blastx) snapshotted as `BlastReport`. Text and XML of the same run must agree on shared fields: scores within 1, e-values equal once the XML one is rounded as BLAST rounds it for text |
| Parser contract | shared suite | run against every `BlastParser`: `canParse` exclusivity, empty input, zero hits, error types |
| Use cases | unit with in-memory fakes | parser selection and errors; CSV content and quoting; `exportView` calls exporter then saver |
| Reducer | pure unit | every action and invariant |
| React | Testing Library with fake services | load, render, select hit, page HSP, toggles; error and empty states; callbacks |
| Browser adapters | Vitest browser mode | `html-to-image` yields non-empty PNG / JPEG; download triggered |
| Accessibility | axe in jsdom and in the browser | no violations on the three views. jsdom runs with the colour-contrast rule off; a real-browser test checks contrast in both themes |
| Layout and theming | Vitest browser mode | what jsdom cannot show: sizes, scrolling, themes, exported images |

**Parity check:** upstream `lib/index.js` is run once in jsdom against the same fixtures and its
table values (scores, cover, e-value, identity) captured as golden JSON. The new core must match.
Every intended deviation is recorded in this document.

The planned manual visual check was replaced by browser tests and screenshots. A visual check by a
person is still owed before the first release.

## 10. Build and packaging

- Vite library mode, ESM only, `.d.ts` emitted.
- `exports`: `"."` (React), `"./core"`, `"./styles.css"`.
- `peerDependencies`: `react` and `react-dom` >=18. `dependencies`: `html-to-image` only.
- `sideEffects: ["*.css"]` so tree-shaking works.
- Demo page under `demo/`, not published.
- License: `GPL-3.0-only`, with attribution to the SING group and the citation
  Blanco-Míguez A, Fdez-Riverola F, Sánchez B, Lourenço A (2018), PLoS ONE 13(10): e0205286.
- CI on Node 22 and 24: typecheck, lint (including import zones), unit and component tests, browser
  tests, build, and the package check (the packed tarball used from scratch projects, `publint`, and
  `attw` with the `esm-only` profile, excluding `styles.css`). One more leg runs typecheck and tests
  on React 18.

## 11. Risks

1. **Parser fragility across BLAST+ versions.** The upstream text parser relies on string
   splitting. Mitigation: fixtures from several programs, though of one version (2.17.0); failures
   surface as `BlastParseError`, never as silently wrong data.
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
| 19 | Per-letter residue colors copied from upstream, with black or white text chosen per background | coloring by residue class; one text colour | parity with upstream, at AA contrast |
| 20 | CSV uses the table's six columns, comma-separated, RFC 4180 | upstream CSV (`; `-separated, first-HSP columns, unquoted) | CSV matches what the table shows and opens correctly; intended deviation |
| 21 | Max score / e-value over all HSPs, identity from the highest-scoring one and never 100 unless perfect; query cover keeps upstream's per-range truncation but merges ranges sharing a residue and caps at 100 | read first HSP only; recompute cover exactly; upstream's strict overlap (can exceed 100) | robust to HSP order while keeping table parity |
| 22 | Scores and e-values keep each format's printed precision | round XML to the text's precision; use the raw XML score | each parser is faithful to its report, as upstream's table is |
| 23 | Canonical coordinates are the text report's; XML swapped to match | XML's own order; always ascending | one meaning of `start > end` for both formats |
| 24 | Image export without network access (`skipFonts`) | embed web fonts by fetching them | the library makes no requests; a custom `ImageExporter` can |
| 25 | Long descriptions wrap | CSS ellipsis | an exported image holds the whole text |
| 26 | Theming through `--blaster-*` variables the library only reads | declare the public variables with defaults | a consumer's value applies from any ancestor, in both themes |
| 27 | Display formatters and the percentage rule live in the domain | format in each view and in the CSV | screen and CSV cannot drift apart |
| 28 | Concatenated reports, text or XML, are read as one | reject; read the first only | multi-run files are common and nothing is dropped silently |
| 29 | A text hit is delimited by `>` and its `Length=` line, not by `>` alone | every `>` line starts a hit | BLAST+ wraps a title before a `>` inside it |
| 30 | A parsed XML query id is composed with its definition like a hit's, without rewriting merged ids | rewrite them as for hits | the text report rewrites them on `>` lines only, and both formats must agree |
| 31 | Where a text `Query=` line could end at a space or inside a token, read it as cut | read it as a space | an id longer than the line stays whole; one of exactly the width is rarer |
| 32 | The grayscale shades are theme variables with public `--blaster-gray-N` inputs; the colour palette is fixed | one ramp for both themes; a dark ramp in the public constants | `#343434` on the dark background is 1.3:1; `BUCKET_COLORS` stays as published and upstream's colours as they are |
