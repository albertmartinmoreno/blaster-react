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
