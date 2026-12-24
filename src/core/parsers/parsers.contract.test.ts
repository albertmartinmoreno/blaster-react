import { runParserContract } from './parserContract';
import { generated, read } from './testSupport';
import { textParser } from './textParser';
import { xmlParser } from './xmlParser';

const reports = (extension: string) =>
  generated.filter((f) => f.endsWith(extension)).map((f) => read(`generated/${f}`));
const fasta = '>seq1 a protein\nMKVLAT\n';

runParserContract('text', textParser, {
  valid: reports('.txt'),
  foreign: [...reports('.xml'), fasta],
  noHits: read('generated/blastp-no-hits.txt'),
});

runParserContract('xml', xmlParser, {
  valid: reports('.xml'),
  foreign: [...reports('.txt'), fasta, '<html><body>Not found</body></html>'],
  noHits: read('generated/blastp-no-hits.xml'),
});
