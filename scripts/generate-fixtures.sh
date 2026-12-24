#!/usr/bin/env bash
# Regenerates fixtures/generated/ from fixtures/src/ with NCBI BLAST+.
# BLAST+ is looked up in $BLAST_BIN, then under .tools/, then on PATH.
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
src=$root/fixtures/src
out=$root/fixtures/generated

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
mkdir -p "$out"

# run NAME PROGRAM DBTYPE [extra search options...]
run() {
  local name=$1 program=$2 dbtype=$3
  shift 3
  # Work inside the temp directory so no local path ends up in the reports.
  cp "$src/$name.db.fasta" "$src/$name.query.fasta" "$work/"
  (
    cd "$work"
    # -parse_seqids makes the XML hit ids match the ids shown in the text report.
    "$BLAST_BIN/makeblastdb" -in "$name.db.fasta" -dbtype "$dbtype" -parse_seqids \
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
