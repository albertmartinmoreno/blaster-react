#!/usr/bin/env bash
# Regenerates fixtures/generated/ from fixtures/src/ with NCBI BLAST+.
# BLAST+ is looked up in $BLAST_BIN, then under .tools/, then on PATH.
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
src=$root/fixtures/src
out=$root/fixtures/generated
regression=$root/fixtures/regression

if [[ -z ${BLAST_BIN:-} ]]; then
  for dir in "$root"/.tools/ncbi-blast-*/bin; do
    [[ -x $dir/blastn ]] && BLAST_BIN=$dir
  done
fi
if [[ -z ${BLAST_BIN:-} ]]; then
  found=$(command -v blastn || true)
  [[ -n $found ]] && BLAST_BIN=$(dirname "$found")
fi
if [[ -z ${BLAST_BIN:-} || ! -x $BLAST_BIN/blastn ]]; then
  echo 'BLAST+ not found: set BLAST_BIN to the directory holding blastn.' >&2
  exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$out" "$regression"

# Makes the XML hit ids match the ids shown in the text report. `seqids= run ...` builds without it.
seqids=-parse_seqids

# run NAME PROGRAM DBTYPE [extra search options...]
# The reports go to $out.
run() {
  local name=$1 program=$2 dbtype=$3
  shift 3
  # Work inside the temp directory so no local path ends up in the reports.
  cp "$src/$name.db.fasta" "$src/$name.query.fasta" "$work/"
  (
    cd "$work"
    "$BLAST_BIN/makeblastdb" -in "$name.db.fasta" -dbtype "$dbtype" ${seqids:+"$seqids"} \
      -title "$name" -out "$name" >/dev/null
    for format in 0:txt 5:xml; do
      "$BLAST_BIN/$program" -db "$name" -query "$name.query.fasta" \
        -outfmt "${format%:*}" -out "$out/$name.${format#*:}" "$@"
    done
  )
  echo "$name"
}

run blastn-multi-hsp      blastn nucl
run blastn-reverse-strand blastn nucl
run blastp-basic          blastp prot
run blastp-two-queries    blastp prot
run blastp-no-hits        blastp prot -evalue 1e-5
run blastx-basic          blastx prot

# Searches that once broke a parser. They have no golden files.
out=$regression run blastp-gt-query-title blastp prot
# Without -parse_seqids the titles of merged entries stay whole, " >" included.
out=$regression seqids= run blastp-gt-subject-title blastp prot
# -parse_deflines puts the XML query id in <Iteration_query-ID>, apart from the definition.
out=$regression run blastp-parse-deflines blastp prot -parse_deflines -evalue 1e-5
# Ids longer than a line of the report. -parse_seqids refuses such ids in a database.
out=$regression seqids= run blastp-long-id blastp prot -evalue 1e-5
