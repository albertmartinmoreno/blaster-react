export type BlastReport = {
  readonly queries: readonly Query[];
};

export type Query = {
  readonly id: string;
  readonly description: string;
  readonly length: number;
  readonly hits: readonly Hit[];
};

export type Hit = {
  readonly id: string;
  readonly description: string;
  readonly length: number;
  readonly hsps: readonly Hsp[];
};

export type Hsp = {
  /** BLAST bit score; may be fractional. */
  readonly score: number;
  readonly eValue: number;
  /** Residue counts over the alignment. */
  readonly identities: number;
  readonly positives: number;
  readonly gaps: number;
  readonly alignLength: number;
  /** Original coordinates: start is greater than end on the reverse strand. */
  readonly queryStart: number;
  readonly queryEnd: number;
  readonly subjectStart: number;
  readonly subjectEnd: number;
  readonly querySeq: string;
  readonly midline: string;
  readonly subjectSeq: string;
};
