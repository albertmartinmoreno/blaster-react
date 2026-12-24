# BlasterJS React Rewrite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a TypeScript React component library that reproduces BlasterJS (BLAST text/XML viewer: graphic, table, single alignment, exports) on a functional hexagonal architecture.

**Architecture:** A framework-free core (`src/core`: domain functions, use cases taking ports, string-based parsers) exported as `pkg/core`, and a React layer (`src/react`: browser adapters, composition root, provider, views) exported as `pkg`. Dependencies point inward only; the boundary is enforced by ESLint zones and a DOM-less tsconfig for the core.

**Tech Stack:** TypeScript (strict), React >=18, Vite (library mode), Vitest, @testing-library/react, vitest-axe, Vitest browser mode (Playwright), ESLint, html-to-image, publint, @arethetypeswrong/cli.

**Spec:** `docs/design/blaster-react-design.md`

**Upstream reference:** clone `https://github.com/sing-group/biojs-vis-blasterjs` (v1.1.3); behavior lives in `lib/index.js`.

## Global Constraints

- Peer dependencies: `react` and `react-dom` `>=18`. Runtime `dependencies`: `html-to-image` only.
- ESM output only, `.d.ts` emitted. `exports`: `"."`, `"./core"`, `"./styles.css"`. `sideEffects: ["*.css"]`.
- License GPL-3.0; README credits the SING group and cites Blanco-Míguez et al. (2018), PLoS ONE 13(10): e0205286.
- `src/core/**` imports nothing from `src/react/**`, `react`, `react-dom`, and uses no DOM global (`window`, `document`, `DOMParser`, `Blob`, `File`).
- `src/react/**` imports the core only through `src/core/index.ts`.
- Domain data is `readonly`; functions return new values and never mutate inputs.
- BLAST strings are rendered as React text only. No `dangerouslySetInnerHTML`, no `innerHTML`.
- No network calls anywhere in the library.
- CSS classes are prefixed `blaster-`; CSS variables are prefixed `--blaster-`.
- Working package name `blaster-react` (final name and scope are an open question; one field to change).
- Commit after every task. Commit messages carry no co-author trailer and no generated-by footer.

## Review Focus

Inputs the spec implies but does not spell out. Each has a pinning test in the task named.

1. **XML with different whitespace** (single-line, re-indented, CRLF): parses to the same `BlastReport` as the pretty-printed file. Upstream is line-based and breaks here. → Task 5.
2. **Legacy text layout `Length = 123`** (spaces around `=`, older BLAST): parses the same as `Length=123`. → Task 4.
3. **A non-BLAST or binary file** (PNG, ZIP, FASTA): `UnsupportedFormatError` quickly; no hang, no partial render. → Tasks 6 and 9.
4. **A short HSP on a long query** (10 residues on a 50,000-residue query): the segment is still visible and clickable (minimum drawn width 2 px). → Task 10.
5. **React StrictMode double-invoked effects and an unchanged `source` re-passed**: one report in state, `onError` and `onHitSelect` fire once per event, selection is not reset. → Task 9.

## Decisions made while planning (deviations from upstream or refinements of the spec)

| # | Decision | Reason |
|---|---|---|
| P1 | Selection is `hitIndex: number \| null`, not `hitId` | upstream selects by first word of the description; the same subject id can appear twice in one query |
| P2 | Residue coloring is per residue letter (`residueColor`), 20 colors copied from upstream `getAminoColor` | upstream colors per letter, not per class |
| P3 | CSV has the table's six columns, comma-separated, RFC 4180 | upstream CSV is `; `-separated with different columns (first-HSP score, e-value, identities, positives, gaps) and no quoting; this is an intended deviation |
| P4 | `maxScore` = max over HSPs, `eValue` = min over HSPs, `identityPercent` = that of the highest-scoring HSP | upstream reads `hsp[0]`; equal when BLAST lists the best HSP first. Golden mismatches are reviewed in Task 5 |
| P5 | Query cover keeps upstream arithmetic: sum over merged ranges of `Math.trunc(100 * (end - start + 1) / queryLength)`; ranges merge only when they strictly overlap | parity with upstream table values |
| P6 | Fixtures are generated with NCBI BLAST+ from small committed FASTA files; real files from the maintainer go in `fixtures/user/` and are picked up automatically | fixture source is an open question; this unblocks work |

## File Structure

```text
package.json  LICENSE  README.md  vite.config.ts  vitest.config.ts  eslint.config.js
tsconfig.json  tsconfig.core.json  tsconfig.react.json
.github/workflows/ci.yml
fixtures/
  src/*.fasta                 inputs used to generate fixtures
  generated/<name>.txt|.xml   BLAST outputs (blastn, blastp, blastx; text + XML per run)
  golden/<name>.json          table values captured from upstream
  user/                       optional maintainer-supplied files
scripts/generate-fixtures.sh  scripts/capture-golden.mjs
src/core/
  domain/model.ts errors.ts coverage.ts scoring.ts residues.ts summary.ts
  application/ports.ts loadReport.ts exportTableCsv.ts exportView.ts viewState.ts
  parsers/normalize.ts textParser.ts xmlParser.ts
  index.ts
src/react/
  adapters/htmlToImageExporter.ts browserFileSaver.ts readSource.ts
  composition/createBlastServices.ts BlastContext.ts BlastProvider.tsx
  hooks/useBlastReport.ts useBlastSelection.ts useExport.ts
  components/BlastViewer.tsx QuerySelector.tsx AlignmentsGraphic.tsx
             AlignmentsTable.tsx SingleAlignment.tsx ExportButtons.tsx StatusMessage.tsx
  styles/blaster.css
  index.ts
demo/index.html demo/main.tsx
```

Tests sit next to sources as `*.test.ts(x)`; browser-mode tests are `*.browser.test.ts(x)`.

---

### Task 1: Scaffold and architecture guardrails

**Files:** Create `package.json`, `LICENSE`, the three tsconfigs, `vite.config.ts`, `vitest.config.ts`, `eslint.config.js`, `.gitignore`, `src/core/index.ts`, `src/react/index.ts`, `src/core/architecture.test.ts`.

**Interfaces:**
- Produces: scripts `npm run typecheck`, `lint`, `test`, `test:browser`, `build`. Vitest projects `core` (environment `node`), `react` (environment `jsdom`), `browser` (Playwright chromium, `*.browser.test.*`).

- [x] **Step 1:** Write `src/core/architecture.test.ts` (runs in the `core` project): `expect(typeof window).toBe('undefined')`, and `await import('./index')` resolves.
- [x] **Step 2:** Create the scaffold. `tsconfig.core.json`: `"lib": ["ES2022"]` (no `DOM`), `include: ["src/core"]`. `tsconfig.react.json`: `"lib": ["ES2022","DOM","DOM.Iterable"]`, `jsx: "react-jsx"`. Both `strict: true`, `noUncheckedIndexedAccess: true`. `typecheck` runs `tsc -p` on both.
- [x] **Step 3:** ESLint zones with `no-restricted-imports`: in `src/core/**` forbid `react`, `react-dom`, `**/react/**`; in `src/core/domain/**` also forbid `../application/**` and `../parsers/**`; in `src/core/application/**` forbid `../parsers/**`; in `src/react/**` forbid `**/core/domain/**`, `**/core/application/**`, `**/core/parsers/**` (only `core/index` allowed).
- [x] **Step 4:** Prove the guardrails: temporarily add `document.title` to `src/core/index.ts` → `npm run typecheck` fails with `Cannot find name 'document'`; temporarily add `import 'react'` → `npm run lint` fails. Remove both.
- [x] **Step 5:** Run `npm run typecheck && npm run lint && npm test`. Expected: all pass.
- [x] **Step 6:** Commit `chore: scaffold library with enforced core/react boundary`.

### Task 2: Fixtures and upstream golden values

**Files:** Create `fixtures/src/*.fasta`, `scripts/generate-fixtures.sh`, `scripts/capture-golden.mjs`, `fixtures/generated/*`, `fixtures/golden/*.json`, `fixtures/README.md`.

**Interfaces:**
- Produces: for each run name `N` in `blastn-multi-hsp`, `blastn-reverse-strand`, `blastp-basic`, `blastp-two-queries`, `blastp-no-hits`, `blastx-basic`: `fixtures/generated/N.txt` (`-outfmt 0`), `fixtures/generated/N.xml` (`-outfmt 5`), and `fixtures/golden/N.json` of shape
  `{ queries: [{ length: number, rows: [{ description, maxScore, totalScore, queryCover, eValue, identities }] }] }` (all row values as the strings upstream renders).

- [x] **Step 1:** Install NCBI BLAST+ locally (`ncbi-blast+` package). Write small public-domain FASTA inputs under `fixtures/src/` (each under 5 kB) chosen so the six runs above produce: several HSPs on one hit, a minus-strand hit, two queries in one file, a query with no hits.
- [x] **Step 2:** Write `scripts/generate-fixtures.sh`: builds temp databases with `makeblastdb`, runs each program twice (`-outfmt 0` and `-outfmt 5`) with identical parameters, writes into `fixtures/generated/`. Record the BLAST+ version in `fixtures/README.md`.
- [x] **Step 3:** Write `scripts/capture-golden.mjs`: loads upstream `lib/index.js` (path passed as argument) in jsdom with the three container divs, instantiates it with `{ string: <fixture text> }`, and for every query option reads the rendered table rows into the golden shape. Captures from both `.txt` and `.xml`; if the two differ, write both as `N.text.json` / `N.xml.json` and list the difference in `fixtures/README.md`.
- [x] **Step 4:** Run both scripts. Expected: 12 generated files, at least 6 golden files, `blastp-no-hits` golden has `rows: []`.
- [x] **Step 5:** Commit `test: add BLAST fixtures and upstream golden values`.

### Task 3: Domain

**Files:** Create `src/core/domain/{model,errors,coverage,scoring,residues,summary}.ts` with `*.test.ts` for the last four.

**Interfaces:**
- Produces:
  ```ts
  // model.ts — types exactly as in spec section 5, all fields readonly
  // errors.ts
  class BlastError extends Error { readonly code: string }
  class UnsupportedFormatError extends BlastError {}   // code 'unsupported-format'
  class BlastParseError extends BlastError { readonly format: 'text'|'xml'; readonly line?: number } // 'parse'
  class BlastLoadError extends BlastError {}           // 'load'
  class ExportError extends BlastError {}              // 'export'
  // coverage.ts
  type Range = { readonly start: number; readonly end: number }
  hspQueryRange(hsp: Hsp): Range                        // normalized so start <= end
  mergeOverlappingRanges(ranges: readonly Range[]): Range[]
  queryCover(hsps: readonly Hsp[], queryLength: number): number
  // scoring.ts
  type Bucket = 1|2|3|4|5
  scoreBucket(score: number): Bucket
  eValueBucket(eValue: number): Bucket
  BUCKET_LABELS: { score: readonly string[]; evalue: readonly string[] }
  BUCKET_COLORS: { color: readonly string[]; grayscale: readonly string[] }
  // residues.ts
  residueColor(char: string): string
  // summary.ts
  type HitSummary = { maxScore: number; totalScore: number; queryCover: number; eValue: number; identityPercent: number }
  summarizeHit(hit: Hit, queryLength: number): HitSummary
  ```

- [x] **Step 1:** Write failing tests:
  - `coverage`: `hspQueryRange({queryStart: 90, queryEnd: 10})` → `{start: 10, end: 90}`. `mergeOverlappingRanges([{1,50},{40,80},{100,120}])` → `[{1,80},{100,120}]`. Touching ranges `[{1,50},{50,80}]` stay separate (strict overlap, P5). Input array is not mutated. `queryCover` for ranges 1–50 and 101–133 on length 200 → `25 + 16 = 41` (per-range truncation, P5).
  - `scoring`: score `39.9→1`, `40→2`, `49.9→2`, `50→3`, `80→4`, `199.9→4`, `200→5`. E-value `101→1`, `100→2`, `1.5→2`, `1→3`, `0.011→3`, `0.01→4`, `0.00002→4`, `0.00001→5`, `0→5`. `BUCKET_COLORS.color` equals `['#5C6D7E','#9B59B6','#5CACE2','#57D68D','#C0392B']`, `grayscale` equals `['#BCBCBC','#989898','#747474','#565656','#343434']`. `BUCKET_LABELS.score` equals `['<40','40-50','50-80','80-200','>=200']`, `evalue` equals `['>100','100-1','1-1e-2','1e-2-1e-5','<1e-5']`.
  - `residues`: `residueColor('A')` → `'#DBFA60'`, `'R'` → `'#5360FB'`, `'W'` → `'#FDD9F9'`, `'-'`, `'X'`, `'a'` → `'#FFFFFF'`.
  - `summary`: hit with HSP scores 50 (e 1e-5, 40/50 identities) and 120 (e 1e-30, 90/100) → `maxScore 120`, `totalScore 170`, `eValue 1e-30`, `identityPercent 90` (P4).
- [x] **Step 2:** Run `npm test -- src/core/domain`. Expected: FAIL (modules missing).
- [x] **Step 3:** Implement. `residueColor`: copy the 20-entry map from upstream `getAminoColor` (`lib/index.js`, last function). `identityPercent` = `Math.round(100 * identities / alignLength)`.
- [x] **Step 4:** Run the tests. Expected: PASS.
- [x] **Step 5:** Commit `feat(core): domain model, coverage, scoring, residue colors, hit summary`.

### Task 4: Text parser

**Files:** Create `src/core/application/ports.ts` (the `BlastParser` interface only), `src/core/parsers/normalize.ts`, `src/core/parsers/textParser.ts`, `textParser.test.ts`.

**Interfaces:**
- Consumes: domain types and errors (Task 3).
- Produces: `normalizeText(text: string): string` (strips BOM, converts CRLF/CR to LF); `interface BlastParser` (spec section 5); `const textParser: BlastParser` with `format: 'text'`.

- [x] **Step 1:** Write failing tests:
  - `canParse`: true for every `fixtures/generated/*.txt`; false for every `.xml`, for `''`, for a FASTA string.
  - Each `.txt` fixture: `parse` result matches a file snapshot (`toMatchFileSnapshot`), and per query the rows built with `summarizeHit` equal the golden rows (`maxScore`, `totalScore`, `queryCover`, `eValue`, `identities` compared as numbers).
  - `blastp-two-queries.txt` → `queries.length === 2`; `blastp-no-hits.txt` → one query, `hits: []`.
  - `blastn-reverse-strand.txt` → some HSP has `subjectStart > subjectEnd`.
  - E-value strings `0.0`, `1e-180`, `e-100` parse to `0`, `1e-180`, `1e-100`.
  - Review Focus 2: `blastp-basic.txt` with every `Length=` rewritten to `Length = ` parses to a deep-equal report.
  - CRLF and BOM variants of `blastp-basic.txt` parse to a deep-equal report.
  - A fixture truncated in the middle of an alignment block throws `BlastParseError` with `format: 'text'`.
  - A report whose query length is missing or `0` throws `BlastParseError`.
- [x] **Step 2:** Run `npm test -- textParser`. Expected: FAIL.
- [x] **Step 3:** Implement `textParser`. Port the logic of upstream `getTextQueries`, `getTextQueryLength`, `parseBlastText`, but as one pass that splits the text into per-query sections (`Query=` lines), then hits (`>` lines), then HSPs (` Score =` lines). `canParse`: after `normalizeText`, the text contains a line starting with `Query=` and does not start with `<?xml` or `<BlastOutput`. Sequence lines for one HSP are concatenated into `querySeq`, `midline`, `subjectSeq` of equal length.
- [x] **Step 4:** Run the tests. Expected: PASS. For any golden mismatch that traces to an upstream defect, keep the correct value, add the case to `fixtures/README.md` under "Intended deviations", and adjust that single assertion.
- [x] **Step 5:** Commit `feat(core): BLAST text (-outfmt 0) parser`.

### Task 5: XML parser and parser contract

**Files:** Create `src/core/parsers/xmlParser.ts`, `xmlParser.test.ts`, `src/core/parsers/parserContract.ts` (shared suite), `parsers.contract.test.ts`.

**Interfaces:**
- Consumes: `BlastParser`, `normalizeText` (Task 4).
- Produces: `const xmlParser: BlastParser` with `format: 'xml'`; `runParserContract(name: string, parser: BlastParser, samples: { valid: string[]; foreign: string[]; noHits: string })`.

- [x] **Step 1:** Write failing tests:
  - Same fixture-snapshot and golden-row checks as Task 4, on `.xml` fixtures.
  - Cross-format: for every run, `xmlParser.parse(N.xml)` and `textParser.parse(N.txt)` agree on query count and length and, per hit and HSP, on `score`, `eValue`, `identities`, `positives`, `gaps`, `alignLength`, the four coordinates and the three sequences.
  - Review Focus 1: `blastp-basic.xml` collapsed to a single line, and the same file re-indented with tabs, each parse to a deep-equal report.
  - XML entities in descriptions (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;`) are decoded.
  - Unclosed `<Hit>` throws `BlastParseError` with `format: 'xml'`.
  - Contract suite, run for both parsers: `canParse` is false for the other format's fixtures and for `''`; `parse` of a foreign string throws `BlastParseError`; the no-hits sample yields `hits: []`; `parse` returns frozen-shape data (calling it twice gives deep-equal, non-identical objects).
- [x] **Step 2:** Run `npm test -- parsers`. Expected: FAIL.
- [x] **Step 3:** Implement `xmlParser` as a string-based element extractor (no `DOMParser`): helpers `elements(xml, tag): string[]` and `text(xml, tag): string | undefined` using tag-name matching that ignores whitespace and line breaks. Map `Iteration` → `Query`, `Hit` → `Hit`, `Hsp` → `Hsp` using the BLAST XML tags (`Iteration_query-def`, `Iteration_query-len`, `Hit_def`, `Hit_id`, `Hit_len`, `Hsp_bit-score`, `Hsp_evalue`, `Hsp_identity`, `Hsp_positive`, `Hsp_gaps`, `Hsp_align-len`, `Hsp_query-from`, `Hsp_query-to`, `Hsp_hit-from`, `Hsp_hit-to`, `Hsp_qseq`, `Hsp_midline`, `Hsp_hseq`). `canParse`: normalized text contains `<BlastOutput`.
- [x] **Step 4:** Run the tests. Expected: PASS. Resolve cross-format disagreements (for example bit score versus raw score) by making both parsers emit the value upstream shows in the table; record the choice in `fixtures/README.md`.
- [x] **Step 5:** Commit `feat(core): BLAST XML (-outfmt 5) parser and parser contract suite`.

### Task 6: Use cases

**Files:** Modify `src/core/application/ports.ts`. Create `loadReport.ts`, `exportTableCsv.ts`, `exportView.ts` with tests. Modify `src/core/index.ts`.

**Interfaces:**
- Produces:
  ```ts
  interface ImageExporter<T> { render(target: T, format: 'png'|'jpeg'): Promise<Uint8Array> }
  interface FileSaver { save(file: { name: string; mimeType: string; data: Uint8Array | string }): Promise<void> }
  loadReport(text: string, deps: { parsers: readonly BlastParser[] }): BlastReport
  buildTableCsv(query: Query): string
  exportTableCsv(query: Query, deps: { fileSaver: FileSaver }): Promise<void>
  exportView<T>(target: T, opts: { name: string; format: 'png'|'jpeg' },
                deps: { imageExporter: ImageExporter<T>; fileSaver: FileSaver }): Promise<void>
  ```
  `src/core/index.ts` exports: domain types and functions, error classes, `BlastParser`, `ImageExporter`, `FileSaver`, `loadReport`, `textParser`, `xmlParser`.

- [x] **Step 1:** Write failing tests with in-memory fakes (`fakeParser`, `recordingFileSaver`, `fakeImageExporter`):
  - `loadReport` uses the first parser whose `canParse` is true and does not call `parse` on the others.
  - `loadReport` with no accepting parser throws `UnsupportedFormatError`. Review Focus 3: the first 2 kB of a PNG decoded as text, a ZIP header, and a FASTA string each throw `UnsupportedFormatError` with the real parsers.
  - `loadReport` rethrows `BlastParseError` unchanged; a report with zero queries throws `BlastParseError`.
  - `buildTableCsv` first line is `Description,Max score,Total score,Query cover,E value,Identities`; a description `Protein "X", putative` is emitted as `"Protein ""X"", putative"`; a description starting with `=`, `+`, `-` or `@` is prefixed with `'`; lines end with `\r\n`.
  - `exportTableCsv` saves `{ name: 'alignments-table.csv', mimeType: 'text/csv;charset=utf-8' }`.
  - `exportView(el, { name: 'alignments', format: 'jpeg' })` calls `render(el, 'jpeg')` then saves `{ name: 'alignments.jpeg', mimeType: 'image/jpeg' }`; `png` → `alignments.png`, `image/png`. If `render` rejects, `save` is not called and the rejection is an `ExportError`.
- [x] **Step 2:** Run `npm test -- src/core/application`. Expected: FAIL.
- [x] **Step 3:** Implement the three use cases.
- [x] **Step 4:** Run the tests. Expected: PASS.
- [x] **Step 5:** Commit `feat(core): loadReport, exportTableCsv and exportView use cases`.

### Task 7: View state reducer

**Files:** Create `src/core/application/viewState.ts`, `viewState.test.ts`.

**Interfaces:**
- Produces:
  ```ts
  type ViewState = { report: BlastReport | null; queryIndex: number; hitIndex: number | null;
                     hspIndex: number; colorBy: 'score'|'evalue'; palette: 'color'|'grayscale' }
  type ViewAction =
    | { type: 'reportLoaded'; report: BlastReport } | { type: 'reportCleared' }
    | { type: 'querySelected'; index: number } | { type: 'hitSelected'; index: number | null }
    | { type: 'hspPaged'; delta: 1 | -1 } | { type: 'colorByToggled' } | { type: 'paletteToggled' }
  const initialViewState: ViewState          // colorBy 'score', palette 'color'
  viewReducer(state: ViewState, action: ViewAction): ViewState
  selectQuery(state): Query | null;  selectHit(state): Hit | null;  selectHsp(state): Hsp | null
  ```
  Add these to `src/core/index.ts` marked `/** @internal */` (with `stripInternal` in the declaration build): the React layer imports them from there, but they are not part of the documented `pkg/core` API.

- [x] **Step 1:** Write failing tests: `reportLoaded` sets `queryIndex 0`, `hitIndex null`, `hspIndex 0` and keeps `colorBy` and `palette`; `querySelected` resets `hitIndex` to `null` and `hspIndex` to `0`, and an out-of-range index returns the same state object; `hitSelected` resets `hspIndex` to `0`, and an out-of-range index returns the same state object; `hspPaged` clamps at `0` and at `hsps.length - 1`; the two toggles flip their values; `reportCleared` returns `initialViewState` values but keeps `colorBy` and `palette`; no action mutates its input (deep-freeze the state in tests).
- [x] **Step 2:** Run `npm test -- viewState`. Expected: FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** Run. Expected: PASS.
- [x] **Step 5:** Commit `feat(core): view state reducer and selectors`.

### Task 8: Browser adapters and composition root

**Files:** Create `src/react/adapters/{htmlToImageExporter,browserFileSaver,readSource}.ts`, `src/react/composition/createBlastServices.ts`, `createBlastServices.test.ts`, `adapters.browser.test.ts`.

**Interfaces:**
- Consumes: ports and use cases from `src/core/index.ts`.
- Produces:
  ```ts
  const htmlToImageExporter: ImageExporter<HTMLElement>   // dynamic import('html-to-image')
  const browserFileSaver: FileSaver                        // Blob + object URL + <a download>, URL revoked after click
  readSource(source: string | Blob): Promise<string>       // rejects with BlastLoadError
  type BlastServiceOverrides = Partial<{ parsers: readonly BlastParser[];
    imageExporter: ImageExporter<HTMLElement>; fileSaver: FileSaver }>
  type BlastServices = {
    loadReport(text: string): BlastReport
    exportTableCsv(query: Query): Promise<void>
    exportView(target: HTMLElement, opts: { name: string; format: 'png'|'jpeg' }): Promise<void>
  }
  createBlastServices(overrides?: BlastServiceOverrides): BlastServices
  ```

- [x] **Step 1:** Write failing tests:
  - jsdom: `createBlastServices({ fileSaver: recording }).exportTableCsv(query)` reaches the recording saver; `createBlastServices({ parsers: [fake] }).loadReport('x')` uses only the fake; with no overrides `loadReport` parses `blastp-basic.txt` and `blastp-basic.xml`.
  - jsdom: importing `src/react/index.ts` does not load `html-to-image` (assert with `vi.mock` factory spy not called).
  - jsdom: `readSource('abc')` → `'abc'`; `readSource(new File(['abc'], 'a.txt'))` → `'abc'`; a Blob whose `text()` rejects → `BlastLoadError`.
  - browser: `htmlToImageExporter.render(div, 'png')` returns bytes starting `89 50 4E 47`; `'jpeg'` returns bytes starting `FF D8`; rendering an element containing inline SVG succeeds; rendering an element wider than the viewport inside an `overflow: hidden` parent yields an image as wide as the element's `scrollWidth`.
  - browser: `browserFileSaver.save(...)` triggers a download named as given (Playwright `download` event) and revokes the object URL.
  - jsdom: when the dynamic import rejects, `render` rejects with `ExportError`.
- [x] **Step 2:** Run `npm test -- src/react && npm run test:browser`. Expected: FAIL.
- [x] **Step 3:** Implement. JPEG rendering passes `backgroundColor: '#ffffff'`.
- [x] **Step 4:** Run both commands. Expected: PASS.
- [x] **Step 5:** Commit `feat(react): browser adapters and composition root`.

### Task 9: Provider and hooks

**Files:** Create `src/react/composition/{BlastContext.ts,BlastProvider.tsx}`, `src/react/hooks/{useBlastReport,useBlastSelection,useExport}.ts`, `BlastProvider.test.tsx`.

**Interfaces:**
- Consumes: `createBlastServices`, `readSource` (Task 8); `viewReducer`, selectors (Task 7).
- Produces:
  ```ts
  type BlastProviderProps = { source?: string | File | null; services?: BlastServices;
    onHitSelect?: (hit: Hit, query: Query) => void; onError?: (error: BlastError) => void;
    children: React.ReactNode }
  useBlastReport(): { status: 'idle'|'loading'|'ready'|'error'; report: BlastReport | null; error: BlastError | null }
  useBlastSelection(): { query: Query | null; queryIndex: number; hit: Hit | null; hitIndex: number | null;
    hsp: Hsp | null; hspIndex: number; colorBy: 'score'|'evalue'; palette: 'color'|'grayscale';
    selectQuery(index: number): void; selectHit(index: number | null): void; pageHsp(delta: 1 | -1): void;
    toggleColorBy(): void; togglePalette(): void }
  useExport(): { exportImage(target: HTMLElement | null, name: string, format: 'png'|'jpeg'): Promise<void>;
    exportCsv(): Promise<void>; error: ExportError | null; busy: boolean }
  ```
  Hooks used outside a provider throw `Error('Blast hooks must be used inside <BlastProvider>')`.

- [x] **Step 1:** Write failing tests (Testing Library, a probe component rendering hook output, fake services):
  - `source` undefined, `null`, `''`, `'  \n'` → status `idle`, `onError` not called.
  - string source → `ready` with the report; `File` source → `loading` then `ready`.
  - failing `loadReport` → status `error`, `onError` called once with that error, nothing thrown during render.
  - stale guard: render with file A (deferred read), re-render with file B, resolve B then A → report is B's.
  - changing `source` resets selection; re-rendering with the same `source` value keeps selection and does not call `loadReport` again.
  - Review Focus 5: inside `<React.StrictMode>`, one failing source calls `onError` exactly once; one `selectHit(0)` calls `onHitSelect` exactly once with `(hit, query)`; after selecting a hit, a parent re-render with the same `source` keeps `hitIndex`.
  - Review Focus 3: a `File` holding PNG bytes → status `error` with `UnsupportedFormatError`.
  - `selectHit(null)` does not call `onHitSelect`.
  - `services` prop omitted → default services are created once (stable across re-renders).
  - `useExport().exportImage` failure sets `error` and resets `busy`; the next success clears `error`.
- [x] **Step 2:** Run `npm test -- BlastProvider`. Expected: FAIL.
- [x] **Step 3:** Implement. `onHitSelect` and `onError` are invoked from event handlers / the load effect's completion, read through a ref so changing callback identity does not re-run the load. The load effect is keyed on `source` and `services` and uses a cancelled flag.
- [x] **Step 4:** Run. Expected: PASS.
- [x] **Step 5:** Commit `feat(react): BlastProvider and hooks`.

### Task 10: AlignmentsGraphic, QuerySelector, shared controls

**Files:** Create `src/react/components/{AlignmentsGraphic,QuerySelector,ExportButtons,StatusMessage}.tsx`, tests, and the corresponding rules in `src/react/styles/blaster.css`.

**Interfaces:**
- Consumes: hooks (Task 9); `hspQueryRange`, `mergeOverlappingRanges`, `scoreBucket`, `eValueBucket`, `BUCKET_LABELS`, `BUCKET_COLORS`, `summarizeHit` (Task 3).
- Produces: `<QuerySelector />`, `<AlignmentsGraphic />` (no required props; optional `className`), `<ExportButtons formats={('png'|'jpeg'|'csv')[]} onExport={(format) => void} disabled? error? />`, `<StatusMessage />` (renders idle placeholder, loading, or error text from `useBlastReport`; role `status` / `alert`).

- [x] **Step 1:** Write failing tests:
  - `QuerySelector` renders nothing for one query; for two queries renders a labelled `<select>` with the query descriptions, and changing it switches the query.
  - Graphic renders one `<g data-hit-index>` row per hit and, per row, one `<rect>` per merged range; rect `x`/`width` are proportional to `range / query.length` within the plot width.
  - Review Focus 4: a 10-residue HSP on a 50,000-residue query has `width >= 2`.
  - Row fill is `BUCKET_COLORS[palette][bucket - 1]` where the bucket comes from the hit's `maxScore` (colorBy `score`) or `eValue` (colorBy `evalue`); toggling "Color by" and "Palette" buttons changes fills and legend labels.
  - Legend shows the five `BUCKET_LABELS` for the active mode. Scale shows ticks from 1 to `query.length`.
  - Each row is focusable, has an accessible name `<description>. Score <maxScore>, E value <eValue>`, and Enter, Space and click select that hit (`aria-current` on the selected row).
  - Hovering or focusing a row shows the same text in a status line; default text is `Hover or focus a row to see its description and scores; select it to show the alignment`.
  - Zero hits → text `No hits found`, export buttons disabled.
  - Export buttons call `exportImage(container, 'alignments', format)`; an export error is shown next to the buttons.
  - `axe` reports no violations.
- [x] **Step 2:** Run `npm test -- AlignmentsGraphic QuerySelector`. Expected: FAIL.
- [x] **Step 3:** Implement. SVG uses a `viewBox` with a fixed 1000-unit plot width and `width: 100%` so it is responsive. Colors come from `BUCKET_COLORS` as inline `fill` so exported images match.
- [x] **Step 4:** Run. Expected: PASS.
- [x] **Step 5:** Commit `feat(react): alignments graphic and query selector`.

### Task 11: AlignmentsTable

**Files:** Create `src/react/components/AlignmentsTable.tsx`, test, CSS rules.

**Interfaces:**
- Consumes: hooks, `summarizeHit`, `ExportButtons`.
- Produces: `<AlignmentsTable />`.

- [x] **Step 1:** Write failing tests:
  - Column headers in order: `Description`, `Max score`, `Total score`, `Query cover`, `E value`, `Identities`; cover and identities are suffixed `%`.
  - For `blastp-basic.txt` the rendered rows equal the golden rows.
  - Default order is file order. Clicking a header sorts ascending, again descending, and sets `aria-sort`; numeric columns sort numerically (`1e-30 < 1e-5 < 0.5`).
  - The description is a `<button>`; activating it selects the hit by its original index (correct after sorting, and when two hits share an id, P1) and marks the row `aria-selected`.
  - A 300-character description is rendered in full in the DOM with a `title`; CSS truncates it.
  - Export: `csv` calls `exportCsv()`, `png`/`jpeg` call `exportImage(container, 'alignments-table', format)`.
  - Zero hits → `No hits found`, exports disabled. `axe` reports no violations.
- [x] **Step 2:** Run `npm test -- AlignmentsTable`. Expected: FAIL.
- [x] **Step 3:** Implement.
- [x] **Step 4:** Run. Expected: PASS.
- [x] **Step 5:** Commit `feat(react): alignments table`.

### Task 12: SingleAlignment

**Files:** Create `src/react/components/SingleAlignment.tsx`, test, CSS rules.

**Interfaces:**
- Consumes: hooks, `residueColor`, `ExportButtons`.
- Produces: `<SingleAlignment lineLength?: number />` (default `60`).

- [x] **Step 1:** Write failing tests:
  - No hit selected → text `Select an alignment to show it here`.
  - With a hit selected: heading is the hit description; a stats line shows score, e-value, identities, positives, gaps of the current HSP.
  - Sequences are split into blocks of `lineLength`; each block has `Query`, midline and `Subject` rows with start and end coordinates; the last block's end coordinates equal `queryEnd` / `subjectEnd`; gaps (`-`) do not advance coordinates.
  - Reverse-strand HSP: subject coordinates decrease across blocks and the first equals `subjectStart`.
  - Each residue is a `<span>` with background `residueColor(char)`; midline characters are uncolored.
  - Previous / Next buttons page HSPs, show `HSP 2 of 3`, are disabled at the ends and hidden when the hit has one HSP.
  - Export calls `exportImage(container, '<first word of description>-alignment', format)` with characters outside `[A-Za-z0-9._-]` replaced by `_`.
  - Sequence text is selectable as plain text and rendered in a monospace block; `axe` reports no violations.
- [x] **Step 2:** Run `npm test -- SingleAlignment`. Expected: FAIL.
- [x] **Step 3:** Implement. Put block splitting in a pure helper `splitAlignment(hsp: Hsp, lineLength: number)` inside the component file and test it directly.
- [x] **Step 4:** Run. Expected: PASS.
- [x] **Step 5:** Commit `feat(react): single alignment view`.

### Task 13: BlastViewer, stylesheet, demo

**Files:** Create `src/react/components/BlastViewer.tsx`, test, `BlastViewer.browser.test.tsx`; finish `src/react/styles/blaster.css`; create `demo/index.html`, `demo/main.tsx`; modify `src/react/index.ts`.

**Interfaces:**
- Produces: `<BlastViewer source onHitSelect? onError? services? className? />`. `src/react/index.ts` exports: `BlastViewer`, `BlastProvider`, `QuerySelector`, `AlignmentsGraphic`, `AlignmentsTable`, `SingleAlignment`, `useBlastReport`, `useBlastSelection`, `createBlastServices`, and types `BlastProviderProps`, `BlastServices`, `BlastServiceOverrides`, plus a re-export of everything public in `src/core/index.ts`.

- [x] **Step 1:** Write failing tests:
  - jsdom end-to-end with real services and `blastp-two-queries.xml`: status → graphic, table and placeholder render; selecting a table row shows the single alignment and calls `onHitSelect`; switching query clears the single alignment.
  - Invalid source shows an `alert` with the error message and no views; then a valid source recovers.
  - `renderToString(<BlastViewer source={text} />)` in the Node project does not throw.
  - browser: with `blaster.css` loaded, each of the three views exports a PNG whose decoded width and height are greater than 0 and whose pixels are not all one color; with `prefers-color-scheme: dark` the root background differs from the light one.
  - browser: at a 320 px wide container no view causes horizontal page overflow (`document.documentElement.scrollWidth <= innerWidth`).
- [x] **Step 2:** Run `npm test -- BlastViewer && npm run test:browser`. Expected: FAIL.
- [x] **Step 3:** Implement the component and finish the stylesheet: variables `--blaster-font`, `--blaster-mono-font`, `--blaster-fg`, `--blaster-bg`, `--blaster-muted`, `--blaster-border`, `--blaster-accent`, `--blaster-row-hover`, `--blaster-radius`, `--blaster-gap`; dark values under `@media (prefers-color-scheme: dark)` and under `.blaster-root[data-theme="dark"]`; visible `:focus-visible` outlines; the table scrolls inside its own container.
- [x] **Step 4:** Build the demo: file input, a textarea for pasted output, a "Load sample" button using a fixture, rendering `<BlastViewer>`. Run `npm run dev`, load each fixture, and check the three views and all exports by hand in a browser.
- [x] **Step 5:** Run all test commands. Expected: PASS.
- [x] **Step 6:** Commit `feat(react): BlastViewer, stylesheet and demo page`.

### Task 14: Packaging, docs, CI

**Files:** Modify `package.json`, `vite.config.ts`, `README.md`. Create `.github/workflows/ci.yml`, `scripts/check-package.mjs`.

- [x] **Step 1:** Write `scripts/check-package.mjs` (run after build): `npm pack` into a temp directory, install the tarball plus `react`/`react-dom` into a scratch project, then in plain Node assert `import('blaster-react/core')` exposes `loadReport`, `textParser`, `xmlParser` and parses a fixture without `react` being loaded (`process.moduleLoadList`/import graph check), `import('blaster-react')` exposes `BlastViewer`, and `blaster-react/styles.css` resolves to a file. Run it. Expected: FAIL (exports not configured).
- [x] **Step 2:** Configure Vite library mode with two entries (`src/react/index.ts`, `src/core/index.ts`), `react`, `react-dom`, `react/jsx-runtime` and `html-to-image` external, CSS emitted as `dist/styles.css`, declarations emitted. Fill `package.json` `exports`, `types`, `files: ["dist"]`, `sideEffects`, `license: "GPL-3.0-only"`, `peerDependencies`.
- [x] **Step 3:** Run `npm run build && node scripts/check-package.mjs && npx publint && npx attw --pack --profile esm-only`. Expected: all pass, no warnings.
- [x] **Step 4:** Write `README.md`: install, quick start (`<BlastViewer>` with a file input), composing parts, `pkg/core` usage in Node, swapping the image exporter via `createBlastServices`, theming variables, supported formats and size limit (about 5 MB), intended deviations from upstream (P1–P5 and any recorded in `fixtures/README.md`), credits and citation, license.
- [x] **Step 5:** Write `ci.yml`: on push and pull request, Node 20 and 22: `npm ci`, `typecheck`, `lint`, `test`, Playwright install + `test:browser`, `build`, package checks from Step 3.
- [x] **Step 6:** Commit `build: package exports, README and CI`.

---

## Spec coverage check

| Spec section | Tasks |
|---|---|
| 4 Architecture, enforcement | 1, 14 |
| 5 Core: domain, ports, use cases, view state | 3, 4, 5, 6, 7 |
| 6 React layer: composition root, components, hooks, data flow, styling | 8, 9, 10, 11, 12, 13 |
| 7 Error handling | 3 (types), 6, 8, 9, 13 |
| 8 Edge cases, security | 4, 5, 6, 7, 9, 10, 11, 12 |
| 9 Testing strategy, parity check | 2, 4, 5, 8, 10–13 |
| 10 Build and packaging | 1, 14 |

## Open items for the maintainer

- Final package name and npm scope (Task 14 uses `blaster-react`).
- Real BLAST output files, if available, into `fixtures/user/` before Task 4.
- Public npm versus private registry (no publish step is in this plan).

## Review

Implemented on branch `feat/react-hexagonal-rewrite` (2026-12-24) by subagent-driven development: one
implementer and one independent reviewer per task, then a whole-branch review, one fix wave, a scoped
re-review and a three-item follow-up.

### What was built

All 14 tasks. A framework-free core (`blaster-react/core`: domain, use cases over ports, text and XML
parsers), a React layer (`blaster-react`: adapters, composition root, provider, hooks, three views,
`BlastViewer`, stylesheet as `blaster-react/styles.css`), fixtures with golden values captured from
upstream BlasterJS 1.1.3, a demo page, README with tested examples, and a CI workflow.

### Evidence (run by the controller at the branch head)

- `npm run typecheck`, `npm run lint`, `npm run build`, `npm run check:package` (own tarball check,
  publint, attw esm-only): exit 0.
- `npm test`: 27 files, 541 tests passed. `npm run test:browser` (Chromium): 5 files, 59 tests passed.
- React 18.3.1: unit and component tests pass (run by the implementer, not re-run by the controller).
- The final reviewer generated real tblastn and tblastx reports and about 30 hostile 5 MB inputs: both
  parsers agree on every field except printed precision; every hostile input ends in under 0.4 s as a
  typed error or a valid parse.
- No commit on the branch carries a co-author or generated-by trailer.

### Not verified

- The CI workflow has never run (nothing was pushed). Node 24 was not run locally.
- Only Chromium was tested; Safari and Firefox are untested.
- No human has looked at the rendered views or exported images beyond one demo screenshot.
- Fixtures are synthetic sequences from one BLAST+ version (2.17.0); no real reports from the
  maintainer were available. tblastn and tblastx have no committed fixture.

### Deviations from this plan and from upstream

Recorded in the design document (decision log) and the README ("Differences from BlasterJS"). The
decisions the controller took during execution, in order:

- Ruling R1: core also gets ESLint no-restricted-globals (window, document, DOMParser, Blob, File, fetch, navigator) for non-test files — tsc alone can't catch Blob/File once node types exist — cost if wrong: a redundant lint rule.
- Ruling R2: Task 2 gets BLAST+ without sudo: official NCBI linux tarball into git-ignored .tools/; if download fails report BLOCKED (no system package install) — cost: one blocked task needing user.
- Ruling R3: Task 9 PNG test uses real createBlastServices() — spec requires real parsers to reject — cost: none.
- Ruling R4: Task 13 SSR test uses `// @vitest-environment node` docblock — cost: none.
- Ruling R5: Task 13 Step 4 manual check replaced by the browser-mode tests + a Playwright screenshot of the demo saved outside git; human visual check listed as owed in final report — cost: visual defects found late.
- Ruling R6: Task 14 proves core is React-free by importing blaster-react/core in a scratch project where react is NOT installed — cost: none.
- Ruling R7: Task 14 CI matrix is Node 22 and 24, not 20 and 22 — Vitest 5/jsdom 31 dropped Node 20 — cost if wrong: one matrix line.
- Ruling R8: Hsp.score = bit score at the precision the report prints (text truncated/rounded, XML unrounded). Text parser tests compare against N.text.json, XML parser against N.xml.json (blastp-no-hits.json for both); totalScore compared at 1 decimal. Cross-format agreement (Task 5) compares score with |Δ|<1 and eValue with 15% relative tolerance (text 0 matches XML < 1e-179); all other fields exact — upstream itself shows different precision per format — cost if wrong: looser cross-format check.
- Ruling R9: identityPercent = Math.round(100*identities/alignLength), but 99 when that is 100 and identities < alignLength (BLAST's own display rule) — keeps text and XML consistent and equal to what BLAST prints; deviates from upstream XML view (shows 100) in that edge — cost if wrong: one-line revert. Carried into Task 4 dispatch together with the two deferred test minors below.
- Ruling R10: canonical HSP coordinates are those the TEXT report prints (queryStart > queryEnd on negative blastx frames; subjectStart > subjectEnd on minus strand). Task 5 XML parser must swap query from/to when Hsp_query-frame < 0 (and hit from/to when Hsp_hit-frame < 0) so both parsers agree — cost if wrong: XML coordinates differ from what XML states literally.
- Ruling R11: promote minor "NO_HITS regex quadratic on long * run" into the fix round — spec Review Focus 3 requires no hang — cost: small extra fix. No report-footer check for files cut between hits (hand-trimmed reports accepted).
- Ruling R12: accept implementer's stricter cross-format e-value check (XML value rounded the way BLAST+ prints text must equal the text value) in place of R8's 15% tolerance — R8's tolerance was wrong for 1-significant-digit text values — cost: test depends on BLAST+ e-value print rule.
- Ruling R13: fix by collecting Iterations from all <BlastOutput> documents (spec edge case: concatenated reports → all queries collected), not by rejecting.
- Ruling R14: display formatting lives in src/core/domain/format.ts, shared by CSV (Task 6) and table/graphic/single view (Tasks 10-12): formatScore(n) = up to 1 decimal, trailing ".0" dropped; formatTotalScore(n) = 1 decimal fixed; formatEValue(n) = "0" for 0, exponential with 2 significant digits (e.g. "1.5e-110") when < 0.001, else up to 3 significant digits; formatPercent(n) = `${n}%`. — plan left formatting undecided and text/XML precision differs — cost: cosmetic rework.
- Ruling R15: exportTableCsv, buildTableCsv, exportView (and Task 7 reducer/selectors) are exported from src/core/index.ts marked /** @internal */ — React layer may only import core/index and the plan's public list omits them — Task 7 adds these exports — cost: none.
- Ruling R16: fold two Task 6 minors into Task 7 dispatch because Task 8 adapters throw ExportError: (a) exportView/exportTableCsv rethrow an existing ExportError unchanged instead of double-wrapping; (b) add LF to the CSV formula-guard start characters — cost: none.
- Ruling R17: Task 8 browser download test may assert via anchor click interception (download attribute, blob content, revokeObjectURL called) if the Playwright `download` event is not reachable from Vitest browser mode — cost: weaker than a real download event.
- Ruling R18: html-to-image default must make zero network requests — call it with skipFonts: true (and no external image fetching needed: views contain no external images); consumers who need embedded web fonts swap the exporter through the port (README) — spec assumption 2 "zero network calls" is binding — cost: exported images use fallback font if the host page restyles --blaster-font with a web font. To be applied in Task 8 fix round (with review findings) together with .gitignore `.vitest/`.
- Ruling R19: views (Tasks 10-13) pass as export target an inner content element that never scrolls itself (the scroll lives on an outer wrapper) — sidesteps the scroll-jump minor and the "inner child clipped" note — cost: none.
- Ruling R20: Task 14 adds a React 18 test run (install react@18 + react-dom@18 + matching types in CI leg or a script) since peer range is >=18 — cost: CI time.
- Ruling R21: waived — the requirement given to the implementer was "state updates after unmount must not warn"; React >=18 never warns and the calls are no-ops; my reviewer brief overstated it as "no state updates". A mounted-ref guard is the discouraged pattern. Code stands — cost if wrong: none user-visible.
- Ruling R22: drawing never below 0.8 scale; outer wrapper scrolls horizontally; rows >= 24 CSS px at min scale; browser test at 320px and 1200px. Promote minor "row data recomputed on every hover" into the fix round — spec performance assumption is ~500 hits — cost: small.
- Ruling R23: long descriptions WRAP instead of CSS-truncating (deviation from spec edge-case "CSS ellipsis") so exported images keep full text — recorded for final report/design doc — cost: taller rows.
- Ruling R24: fold into Task 12 dispatch (accessibility aim WCAG AA): selected row's description button gets aria-current="true"; fix the case-insensitive sort test so it would fail on code-unit order — cost: none.
- Ruling R25 (to apply in Task 12 fix round with review findings): residue text colour is chosen per background — black or white, whichever has the higher WCAG contrast — so the upstream palette stays (parity) and every residue meets AA 4.5:1 (R on #5360FB is 4.4:1 with black); add a test over all 20 colours asserting >= 4.5:1. HSP paging buttons use aria-disabled (and ignore activation) instead of the disabled attribute so keyboard focus is not lost at the ends. — cost: none.
- Ruling R26: public --blaster-* variables are consumer inputs, never declared by the library; theme defaults in private --_blaster-* vars on :where(.blaster-root) (zero specificity) with dark variants; overrides must win from root, ancestor or inline, in light and dark; browser tests. Supersedes the "defined once on .blaster-root" instruction — spec names CSS variables as THE theming mechanism — cost: slightly more CSS.
- Ruling R27: accept .attw.json exclusion of styles.css (CSS entry has no types to check) — cost: none.
- Ruling R28: final fix wave includes I-1..I-5 plus cheap minors (public types, runtime internals, numeric validation, XML2, positives %, README, hygiene) — cost: larger single wave.
- Ruling R29: query cover merges ranges sharing a residue (<=) and clamps at 100 — upstream arithmetic can report >100%, a scientist reads that as a bug — intended deviation from upstream parity (was plan decision P5) — cost if wrong: cover differs from upstream on touching HSPs.
- Ruling R30: close these 3 residual minors with one small follow-up by the same implementer, verified by controller (tests + diff read) instead of parking — the skill says no second fix wave, but (2) is a silent-wrong-data path created by my own A1 ruling and project CLAUDE.md demands root-cause fixes — cost if wrong: one extra small dispatch.

### Known open items

- An `async` consumer callback that rejects is not caught (documented in the README).
- Mixed text + XML concatenation loads only the first format; XML comments and CDATA are not
  understood; `-parse_deflines` XML query ids are untested.
- `aria-selected` on table rows, tick placement on short queries, the 320 px heading clip, translucent
  JPEG backgrounds and `color-scheme` at zero specificity are cosmetic and left as they are.
- Package name and registry are still to be decided; nothing is published.

