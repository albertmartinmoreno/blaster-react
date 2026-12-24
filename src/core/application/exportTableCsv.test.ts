import { describe, expect, it } from 'vitest';
import { ExportError } from '../domain/errors';
import type { Hit, Hsp, Query } from '../domain/model';
import { buildTableCsv, exportTableCsv } from './exportTableCsv';
import { recordingFileSaver } from './testFakes';

const hsp: Hsp = {
  score: 385,
  eValue: 1.49743e-110,
  identities: 90,
  positives: 95,
  gaps: 0,
  alignLength: 100,
  queryStart: 1,
  queryEnd: 100,
  subjectStart: 1,
  subjectEnd: 100,
  querySeq: 'A',
  midline: 'A',
  subjectSeq: 'A',
};

const hit = (description: string): Hit => ({ id: 'h', description, length: 300, hsps: [hsp] });

const query = (...descriptions: string[]): Query => ({
  id: 'q',
  description: 'q',
  length: 200,
  hits: descriptions.map(hit),
});

const HEADER = 'Description,Max score,Total score,Query cover,E value,Identities';
const VALUES = '385,385.0,50%,1.5e-110,90%';

/** The description field of the single row. */
const field = (description: string) =>
  buildTableCsv(query(description)).slice(`${HEADER}\r\n`.length, -`,${VALUES}\r\n`.length);

describe('buildTableCsv', () => {
  it('writes a header and one row per hit, each ending in CRLF', () => {
    expect(buildTableCsv(query('first', 'second'))).toBe(
      `${HEADER}\r\nfirst,${VALUES}\r\nsecond,${VALUES}\r\n`,
    );
  });

  it('writes only the header for a query without hits', () => {
    expect(buildTableCsv(query())).toBe(`${HEADER}\r\n`);
  });

  it.each([
    ['Protein "X", putative', '"Protein ""X"", putative"'],
    ['a,b', '"a,b"'],
    ['say "a"', '"say ""a"""'],
    ['two\nlines', '"two\nlines"'],
    ['two\rlines', '"two\rlines"'],
    [' leading', '" leading"'],
    ['trailing ', '"trailing "'],
    ['plain words', 'plain words'],
  ])('writes the description %j as %j', (description, written) => {
    expect(field(description)).toBe(written);
  });

  it.each([
    ['=1+1', "'=1+1"],
    ['+1', "'+1"],
    ['-1', "'-1"],
    ['@SUM(A1)', "'@SUM(A1)"],
    ['\tcmd', "'\tcmd"],
    ['\rcmd', '"\'\rcmd"'],
    ['\n=cmd', '"\'\n=cmd"'],
    ['=HYPERLINK("x","y")', '"\'=HYPERLINK(""x"",""y"")"'],
    ['a=b', 'a=b'],
  ])('guards the description %j against formula injection', (description, written) => {
    expect(field(description)).toBe(written);
  });
});

describe('exportTableCsv', () => {
  it('saves the table as a CSV file', async () => {
    const fileSaver = recordingFileSaver();

    await exportTableCsv(query('first'), { fileSaver });

    expect(fileSaver.saved).toEqual([
      {
        name: 'alignments-table.csv',
        mimeType: 'text/csv;charset=utf-8',
        data: buildTableCsv(query('first')),
      },
    ]);
  });

  it('rejects with an ExportError when saving fails', async () => {
    const cause = new Error('disk full');
    const result = exportTableCsv(query('first'), { fileSaver: recordingFileSaver(cause) });

    await expect(result).rejects.toBeInstanceOf(ExportError);
    await expect(result).rejects.toMatchObject({ cause });
  });

  it('rethrows an ExportError unchanged', async () => {
    const error = new ExportError('blocked');
    const result = exportTableCsv(query('first'), { fileSaver: recordingFileSaver(error) });

    await expect(result).rejects.toBe(error);
  });
});
