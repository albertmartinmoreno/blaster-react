# blaster-react

React components for viewing BLAST results: a graphic of the hits along the query, a sortable table
of their scores, and the alignment of each one, residue by residue. It is a rewrite in TypeScript and
React of [BlasterJS](https://github.com/sing-group/biojs-vis-blasterjs) by the SING group.

- Reads BLAST+ pairwise text (`-outfmt 0`) and XML (`-outfmt 5`) in the browser. No server, and the
  library makes no network requests of its own: the report never leaves the page.
- Exports each view as PNG or JPEG, and the table as CSV.
- The parsers and scoring logic are also published alone, as `blaster-react/core`, which needs
  neither React nor a browser.
- ESM only, with type declarations. React 18 or later.

## Install

The package is not yet published to npm, and the name `blaster-react` is provisional. Build a tarball
from a clone of this repository:

```sh
npm ci
npm run build
npm pack
```

Then, in your application:

```sh
npm install /path/to/blaster-react-0.0.0.tgz react react-dom
```

## Quick start

`BlastViewer` is the whole viewer. It takes the report as a string or a `File`; where that comes from
(a file input, a request, your own state) is up to you. Import the stylesheet once.

<!-- example: examples/QuickStart.tsx -->
```tsx
import { useState } from 'react';
import { BlastViewer } from 'blaster-react';
import 'blaster-react/styles.css';

export function QuickStart() {
  const [file, setFile] = useState<File | null>(null);

  return (
    <>
      <label>
        BLAST result (text or XML){' '}
        <input type="file" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      </label>
      <BlastViewer
        source={file}
        onHitSelect={(hit, query) => console.log(query.id, hit.id)}
        onError={(error) => console.error(error.message)}
      />
    </>
  );
}
```

A new `source` replaces the report. A blank or missing one shows a placeholder, and a report that
cannot be read shows its error. A callback of yours that throws synchronously is caught, reported with
`console.error` and changes nothing else; a rejected promise from an `async` callback is yours to
handle.

The props are exported as the type `BlastViewerProps`.

| Prop          | Type                               | Meaning                                                        |
| ------------- | ---------------------------------- | -------------------------------------------------------------- |
| `source`      | `string \| File \| null`           | The report                                                     |
| `onHitSelect` | `(hit: Hit, query: Query) => void` | A hit was selected, in the graphic or the table                |
| `onError`     | `(error: BlastError) => void`      | Loading or exporting failed                                    |
| `services`    | `BlastServices`                    | Your own parsers, image exporter or file saver; see below      |
| `theme`       | `'light' \| 'dark'`                | Forces a theme; left out, it follows the operating system      |
| `className`   | `string`                           | Added to the viewer's root element                             |

The components run in the browser. They are safe to import and render on a server, where nothing is
loaded yet. The package carries no `'use client'` directive, so with React Server Components (the
Next.js App Router, for example) render them from a client component of your own.

## Composing the parts

`BlastProvider` loads the report and holds the selection. Inside it, place any of
`QuerySelector`, `AlignmentsGraphic`, `AlignmentsTable` and `SingleAlignment` where you want them,
next to your own components. `BlastProvider` takes the `source`, `services`, `onHitSelect` and
`onError` props above.

<!-- example: examples/Parts.tsx -->
```tsx
import {
  AlignmentsGraphic,
  AlignmentsTable,
  BlastProvider,
  QuerySelector,
  SingleAlignment,
  useBlastReport,
  useBlastSelection,
} from 'blaster-react';
import 'blaster-react/styles.css';

function Summary() {
  const { status, error } = useBlastReport();
  const { query, hit } = useBlastSelection();

  if (status === 'error') return <p role="alert">{error?.message}</p>;
  if (!query) return <p role="status">{status}</p>;
  return (
    <p>
      {query.hits.length} hits{hit && `, showing ${hit.id}`}
    </p>
  );
}

export function Parts({ report }: { report: string | File }) {
  return (
    <BlastProvider source={report}>
      {/* The class that gives the parts the theme of the viewer. */}
      <div className="blaster-root">
        <Summary />
        <QuerySelector />
        <AlignmentsTable />
        <SingleAlignment lineLength={80} />
        <AlignmentsGraphic />
      </div>
    </BlastProvider>
  );
}
```

Every part takes a `className`. `SingleAlignment` also takes `lineLength`, the number of alignment
columns per line (default 60, at least 10).

Two hooks give your components what the parts use. Both throw when they are called outside a
`BlastProvider` (or a `BlastViewer`).

- `useBlastReport()` returns a `BlastReportState`: `status` (`'idle'`, `'loading'`, `'ready'` or
  `'error'`), `report` and `error`.
- `useBlastSelection()` returns a `BlastSelection`: `query`, `hit` and `hsp` (the selected ones, or `null`), their
  positions `queryIndex`, `hitIndex` and `hspIndex`, the settings `colorBy` and `palette`, and the
  actions `selectQuery(index)`, `selectHit(index)`, `pageHsp(1 or -1)`, `toggleColorBy()` and
  `togglePalette()`.

## Parsing without React

`blaster-react/core` turns a report into plain, read-only objects and computes what the views show.
It has no dependency on React or the DOM, so it also runs in Node:

<!-- example: examples/parse-report.mjs -->
```js
// node parse-report.mjs <BLAST result, text or XML>
import { readFile } from 'node:fs/promises';
import {
  BlastError,
  formatEValue,
  formatPercent,
  formatScore,
  loadReport,
  summarizeHit,
  textParser,
  xmlParser,
} from 'blaster-react/core';

const text = await readFile(process.argv[2], 'utf8');

try {
  const report = loadReport(text, { parsers: [textParser, xmlParser] });
  for (const query of report.queries) {
    console.log(query.description || query.id);
    for (const hit of query.hits) {
      const { maxScore, queryCover, eValue } = summarizeHit(hit, query.length);
      const columns = [formatScore(maxScore), formatPercent(queryCover), formatEValue(eValue)];
      console.log(`  ${hit.id}\t${columns.join('\t')}`);
    }
  }
} catch (error) {
  if (!(error instanceof BlastError)) throw error;
  console.error(`${error.name}: ${error.message}`);
  process.exitCode = 1;
}
```

A `BlastReport` has `queries`, each with `hits`, each with `hsps`. `summarizeHit` gives the values of
one table row. `loadReport` throws `UnsupportedFormatError` for text that is neither format and
`BlastParseError` for a damaged report; both extend `BlastError`.

### Core API reference

Everything `blaster-react/core` exports. `blaster-react` exports all of it too.

| Name | What it is |
| ---- | ---------- |
| `loadReport(text, { parsers })` | Parses with the first parser that accepts the text |
| `textParser`, `xmlParser` | The parsers of `-outfmt 0` and `-outfmt 5`, each a `BlastParser` |
| `summarizeHit(hit, queryLength)` | The `HitSummary` of one table row |
| `formatScore`, `formatTotalScore`, `formatEValue`, `formatPercent` | Writes a value as the table and the CSV do |
| `queryCover(hsps, queryLength)` | Percentage of the query the HSPs cover, at most 100 |
| `hspQueryRange(hsp)` | The `Range` of the query an HSP covers, with `start <= end` |
| `mergeOverlappingRanges(ranges)` | Merges the ranges that share a residue, sorted by start |
| `scoreBucket(score)`, `eValueBucket(eValue)` | The `Bucket`, from 1 (weakest) to 5, that colours a hit |
| `BUCKET_LABELS` | Legend texts of the buckets, under `score` and `evalue`, indexed by `bucket - 1` |
| `BUCKET_COLORS` | Colours of the buckets, under `color` and `grayscale`, indexed by `bucket - 1` |
| `residueColor(char)` | Background colour of a residue letter; white for any other character |
| `residueTextColor(char)` | Black or white, whichever contrasts more with `residueColor(char)` |
| `BlastError` | Base of the errors below; has a `code` |
| `UnsupportedFormatError` | No parser accepts the text |
| `BlastParseError` | A damaged report; has its `format` and, for text, usually the `line` |
| `BlastLoadError` | The report could not be read, from a `File` for example |
| `ExportError` | An image or a CSV could not be made or saved |

The types `BlastReport`, `Query`, `Hit`, `Hsp`, `HitSummary`, `Range`, `Bucket`, `BlastParser`,
`ImageExporter` and `FileSaver` are exported as well.

## Replacing the image exporter

Images are made with [html-to-image](https://github.com/bubkoo/html-to-image), downloaded only on the
first export. The built-in exporter does not embed web fonts, because that means fetching them: an
exported image uses the fonts installed where it is drawn.

The library's own views hold nothing that would be fetched for an image. What you put in them can:
html-to-image requests a `background-image: url(...)` of your stylesheet, or an `<img>`, that is
inside an exported element.

To embed web fonts or external images, or to use another library, pass your own `ImageExporter` to
`createBlastServices`. This one uses html-to-image with its defaults, which fetch the fonts; add
`html-to-image` to your own dependencies for it.

<!-- example: examples/CustomExporter.tsx -->
```tsx
import { BlastViewer, createBlastServices, ExportError, type ImageExporter } from 'blaster-react';
import { toBlob } from 'html-to-image';
import 'blaster-react/styles.css';

/** Images at three times the size, with the web fonts of the page embedded. */
const imageExporter: ImageExporter<HTMLElement> = {
  async render(target, format) {
    const blob = await toBlob(target, { type: `image/${format}`, pixelRatio: 3 });
    if (!blob) throw new ExportError('The browser produced no image');
    return new Uint8Array(await blob.arrayBuffer());
  },
};

// Made once, outside any component: a new object loads the report again.
const services = createBlastServices({ imageExporter });

export function CustomExporter({ report }: { report: string | File }) {
  return <BlastViewer source={report} services={services} />;
}
```

Create the `services` object once. A new one on every render loads the report again each time.
`createBlastServices` takes a `BlastServiceOverrides`: `imageExporter`, `parsers` and `fileSaver`,
each optional.

## Theming

Set any of these CSS variables on any ancestor of the viewer (`:root` included), on the element with
class `blaster-root`, on a single part, or inline. They apply in the light and dark themes alike.

| Variable            | What it sets                             |
| ------------------- | ---------------------------------------- |
| `--blaster-font`    | Font of the viewer                       |
| `--blaster-mono-font` | Font of the alignment                |
| `--blaster-fg`      | Text                                     |
| `--blaster-bg`      | Background, also of exported images      |
| `--blaster-muted`   | Secondary text                           |
| `--blaster-border`  | Borders                                  |
| `--blaster-accent`  | Focus outlines                           |
| `--blaster-error`   | Error messages                           |
| `--blaster-row-hover` | Hovered hit                            |
| `--blaster-radius`  | Corner radius                            |
| `--blaster-gap`     | Space between controls                   |
| `--blaster-gray-1` to `--blaster-gray-5` | Grayscale palette of the graphic, from the weakest matches to the strongest |

Two more control the graphic: `--blaster-graphic-max-height` (default `30rem`, then it scrolls) and
`--blaster-graphic-font-size` (default `14px`).

<!-- example: examples/theme.css -->
```css
/* Any ancestor of the viewer will do, `:root` included. */
.my-app {
  --blaster-font: 'Inter', sans-serif;
  --blaster-accent: #7c3aed;
  --blaster-radius: 8px;
  --blaster-graphic-max-height: 40rem;
}
```

The viewer follows the operating system's light or dark preference. The `theme` prop, or
`data-theme="light"` / `data-theme="dark"` on the `blaster-root` element, forces one. When you compose
the parts yourself, wrap them in an element with class `blaster-root` to get the themes. All class
names start with `blaster-`.

In the grayscale palette the strongest matches are the ones that stand out most from the background:
darkest in the light theme, lightest in the dark one. A part used outside `blaster-root` has the
light shades. If you set `--blaster-bg` to a dark colour under the light theme, set the shades too.
The colour palette is the same in both themes, and so is `BUCKET_COLORS`, whose `grayscale` entry
holds the light shades.

## Supported input

| Format             | BLAST+ option |
| ------------------ | ------------- |
| Pairwise text      | `-outfmt 0`   |
| XML                | `-outfmt 5`   |

Tested against the output of NCBI BLAST+ 2.17.0 for `blastn`, `blastp` and `blastx`. Several reports
concatenated in one file, text or XML, are read as one report with all their queries.

Known limits:

- `tblastn` and `tblastx` coordinates are handled, but no real report of theirs is in the tests.
- Legacy `blastall`, multi-round PSI-BLAST reports, the XML of NCBI's web BLAST and BLAST XML2
  (`-outfmt 14` and `16`) are unsupported or untested.
- A text report cut off cleanly between two hits is read without an error: the format gives no way
  to tell.
- With `-parse_deflines`, the XML report cannot say everything the text report does: a query whose
  own id reads `Query_1` is named by its definition, a definition that is literally `unnamed protein
  product` counts as none, and a query with an empty definition line is `Query_1` in text but
  `unnamed protein product` in XML.
- The text report cuts a query id or word that is longer than its line, and the parser puts it
  together again. It cannot always tell such a cut from a space: an id or word of exactly 68
  characters, with no comma or hyphen, is read as glued to the word after it; a space is also lost
  after a comma or a hyphen that ends a line holding no other space, when a very long word follows.
  A long token with non-ASCII characters can keep a space where it was cut. The XML report has none
  of these limits.
- Meant for inputs up to about 5 MB. Parsing runs on the main thread and the views are not
  virtualized.
- Scores and E values come at the precision each format prints them with, so the text and XML reports
  of one search can show different values: an E value that the text report prints as `2e-70` is shown
  as `2.0e-70`, while the XML report gives `2.5e-70`.
- `blastn` text reports print soft-masked residues in lowercase, which the viewer does not colour; XML
  reports print them in uppercase. The same alignment can therefore be coloured differently.

## Differences from BlasterJS

- A hit is selected by its position in the list, not by the first word of its description, which two
  hits can share.
- The CSV export has the six columns of the table, comma-separated and quoted as in RFC 4180, and a
  description that a spreadsheet would run as a formula is prefixed with `'`. BlasterJS writes other
  columns, separated by `; ` and unquoted.
- Max score and E value are the best over all HSPs of a hit, and the identity percentage is that of
  its highest-scoring HSP. BlasterJS reads the first HSP.
- The identity percentage is rounded as BLAST prints it: an imperfect match never shows 100%.
  BlasterJS can show 100% for one from XML.
- Long descriptions wrap in the table instead of being cut off.
- Residue text is black or white, whichever meets WCAG AA contrast on its background. The background
  colours are those of BlasterJS.
- No Bootstrap and no html2canvas. Images are made with html-to-image, loaded on demand.
- It is a component, not a constructor working on element ids, and it has no file input of its own.

Query cover keeps most of the arithmetic of BlasterJS: each merged range of the query is truncated to a
whole percentage, and these are added up. Unlike BlasterJS, ranges that share a residue are merged, so
none is counted twice, and the sum never exceeds 100%.

## Development

```sh
npm ci
npm run dev           # demo page
npm run typecheck && npm run lint && npm test
npx playwright install chromium
npm run test:browser
npm run build && npm run check:package
```

The code blocks of this file are the files of `examples/`, and a test checks that they match.

## Credits and citation

This is a rewrite of [BlasterJS](https://github.com/sing-group/biojs-vis-blasterjs) (v1.1.3), by the
SING group of the University of Vigo. If you use it in published work, cite the original:

> Blanco-Míguez A, Fdez-Riverola F, Sánchez B, Lourenço A (2018), PLoS ONE 13(10): e0205286.

## License

[GPL-3.0-only](LICENSE).
