# Fixtures

| Directory    | Content                                                                |
| ------------ | ---------------------------------------------------------------------- |
| `src/`       | FASTA inputs: `N.query.fasta` and `N.db.fasta` for each run `N`        |
| `generated/` | BLAST+ reports for each run: `N.txt` (`-outfmt 0`), `N.xml` (`-outfmt 5`) |
| `regression/` | The same, for searches that once broke a parser                       |
| `golden/`    | Table rows that upstream BlasterJS renders for those reports           |
| `user/`      | Real BLAST outputs added by maintainers                                |

## Provenance of the sequences

Every sequence in `src/` is synthetic. None comes from a database or an organism, so there are no
third-party rights or accessions to track. They were drawn at random (seeded pseudo-random
generator, uniform over the 4 nucleotides or 20 amino acids), and the database sequences were then
derived from the queries by substitutions, deletions, insertions, fragmenting, reverse
complementing and, for `blastx-basic`, back-translation with one codon per amino acid. Unrelated
spacers, flanks and decoys are further random sequence. The committed FASTA files are the source of
truth. Each definition line says what its sequence is meant to exercise.

## Runs

| Run                     | Program | What it covers                                                                                  |
| ----------------------- | ------- | ----------------------------------------------------------------------------------------------- |
| `blastn-multi-hsp`      | blastn  | several HSPs on one hit, including HSPs that overlap on the query                                |
| `blastn-reverse-strand` | blastn  | Plus/Minus HSPs, and a hit with one HSP on each strand                                           |
| `blastp-basic`          | blastp  | gaps, a definition line wrapped over several lines, low-scoring HSPs                             |
| `blastp-two-queries`    | blastp  | two queries in one report                                                                        |
| `blastp-no-hits`        | blastp  | a query without hits (run with `-evalue 1e-5`)                                                   |
| `blastx-basic`          | blastx  | translated query, positive and negative frames, a query name wrapped over two lines              |

Apart from the `-evalue` above, every search uses the program defaults. Databases are built with
`makeblastdb -parse_seqids`, so that hit ids are the same in the text and XML reports (see below for
the exceptions among the regression runs).

## Regression runs

`regression/` holds reports of searches that once broke a parser. They have no golden files: the
tests state the expected values, and check that the text and XML parses of each run agree. Their
inputs are in `src/`, synthetic like the others.

| Run                       | Program | What it covers                                                        |
| ------------------------- | ------- | --------------------------------------------------------------------- |
| `blastp-gt-query-title`   | blastp  | a query title that wraps onto a line starting with `>`                |
| `blastp-gt-subject-title` | blastp  | the same in subject titles, in several hits                           |
| `blastp-parse-deflines`   | blastp  | `-parse_deflines` (and `-evalue 1e-5`): a query without a description |
| `blastp-long-id`          | blastp  | query and subject ids longer than a line (and `-evalue 1e-5`)         |

`blastp-gt-subject-title` is built without `-parse_seqids`, which keeps the titles of merged entries
whole, `>` included. `blastp-long-id` is built without it too, as `-parse_seqids` refuses such long
ids.

### How BLAST+ 2.17.0 wraps a title

On the `>` lines of hits it breaks only after a space, which stays at the end of the line. The id it
puts in front of a title is not wrapped.

On the `Query=` line (`NStr::Wrap`, 68 characters without the label) it breaks at the last space that
fits, and drops it. In a line without a space it breaks after the last comma, else after the last
hyphen, else at the width, inside the token. The parser tells these apart by the line and the token
that follows it, except in two cases, both read as a cut through the token, which keeps an id longer
than a line whole:

- a line of exactly 68 characters without a space, comma or hyphen: an id or word of exactly that
  length, followed by a space, is glued to the next word;
- a line without a space that ends in a comma or a hyphen, followed by a word too long to share the
  line: the space after that comma or hyphen is lost.

BLAST+ counts bytes, so a long token with non-ASCII characters can keep a space where it was cut.

## Regenerating

The reports were produced with **NCBI BLAST+ 2.17.0+** (official Linux x64 tarball).

```sh
scripts/generate-fixtures.sh            # BLAST_BIN=<dir with blastn> to choose the binaries
node scripts/capture-golden.mjs <upstream>/lib/index.js
```

`<upstream>` is a checkout of
[sing-group/biojs-vis-blasterjs](https://github.com/sing-group/biojs-vis-blasterjs); the golden
files here come from v1.1.3 (commit `ed8cfd8`). Its two CommonJS helpers, `js-class` and
`js-extend`, are replaced by equivalent stand-ins inside the capture script, so nothing needs to be
installed in the checkout.

Regenerating changes the `Posted date` line of the text reports.

## Golden files

Shape: `{ queries: [{ length, rows: [{ description, maxScore, totalScore, queryCover, eValue,
identities }] }] }`. Row values are the strings upstream renders; `length` is the number at the end
of its query ruler.

Upstream shows text and XML reports of the same run differently, so every run with hits has two
files, `N.text.json` and `N.xml.json`. `blastp-no-hits` renders the same from both and has a single
`N.json`.

### Differences between text and XML

Rows, row order, descriptions, query lengths, query cover and identities are the same. Only the
numbers differ, because upstream shows each report's own precision:

| Column       | Text                                  | XML                                             |
| ------------ | ------------------------------------- | ----------------------------------------------- |
| `maxScore`   | rounded bit score (`778`, `73.2`)     | unrounded bit score (`778.56`, `73.1738`)       |
| `totalScore` | sum of the rounded scores (`759.0`)   | sum of the unrounded scores, 1 decimal (`759.4`) |
| `eValue`     | `0.0`, `1e-110`, `9.0`                | `0`, `1.49743e-110`, `8.97039`                  |

The text `totalScore` can therefore differ from the XML one by more than rounding its last digit.

### What the two parsers give

`textParser` and `xmlParser` each emit the numbers at their own report's precision, as upstream's
table does: `Hsp.score` is the rounded bit score from text and `Hsp_bit-score` (not the raw
`Hsp_score`) from XML. Everything else is the same, with two consequences of BLAST's own output:

- The text report rounds e-values, to one significant digit below 0.0009 (`2e-80` for
  `1.5629e-80`), so the two can differ by tens of percent.
- XML coordinates are reoriented to the ones the text report prints: `start > end` on a negative
  strand or frame.

The parsers can also differ where BLAST itself writes different things: an untitled protein in a
database built with `-parse_seqids` is `unnamed protein product` in text and untitled in XML, and
filtered residues of a `tblastx` query are lowercase in text and `X` in XML. A definition that literally
contains `&amp;` stays `&amp;` in text but decodes to `&` in XML, because BLAST+ does not escape it
again.

### Upstream behavior worth knowing

- `maxScore`, `eValue` and `identities` are those of the first HSP of the hit.
- `queryCover` truncates each merged query range to a whole percentage and adds up the results.

## Upstream failures

None: v1.1.3 rendered every report in `generated/`, in both formats.

## Your own reports

Maintainers can put real BLAST outputs in `user/` to try them against the parsers. Only commit
reports whose content may be published under this repository's license.
