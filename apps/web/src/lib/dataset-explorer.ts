/**
 * Safe, read-only biological dataset inspector for FASTA, CSV, and TSV files.
 * Enforces strict size limits, never executes code, and clearly tags all outputs
 * as raw uploaded data statistics (distinct from model predictions).
 */

export const MAX_DATASET_BYTES = 2 * 1024 * 1024; // 2 MB cap

export interface FastaInspectionResult {
  format: 'fasta';
  dataProvenance: 'raw_uploaded_dataset';
  sequenceCount: number;
  inferredAlphabet: 'dna' | 'rna' | 'protein' | 'mixed';
  minLength: number;
  maxLength: number;
  meanLength: number;
  gcContentPercent: number | null;
  previewHeaders: string[];
}

export interface TabularInspectionResult {
  format: 'csv' | 'tsv';
  dataProvenance: 'raw_uploaded_dataset';
  rowCount: number;
  columnCount: number;
  columns: Array<{
    name: string;
    nonEmptyCount: number;
    missingCount: number;
    numericStats: { min: number; max: number; mean: number } | null;
  }>;
  previewRows: Array<Record<string, string>>;
}

export type DatasetInspectionResult = FastaInspectionResult | TabularInspectionResult;

export function inspectFasta(content: string): FastaInspectionResult {
  const trimmed = (content || '').trim();
  if (!trimmed.startsWith('>')) {
    throw new Error('Invalid FASTA format: must begin with a header line starting with ">".');
  }

  const headers: string[] = [];
  const sequences: string[] = [];
  let currentSeq = '';

  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('>')) {
      if (headers.length > 0) sequences.push(currentSeq);
      headers.push(line.slice(1).trim().slice(0, 120));
      currentSeq = '';
    } else {
      currentSeq += line.replace(/\s+/g, '').toUpperCase();
    }
  }
  if (headers.length > 0) sequences.push(currentSeq);

  const nonEmptySeqs = sequences.filter((s) => s.length > 0);
  if (nonEmptySeqs.length === 0) {
    throw new Error('FASTA contains no sequence residues.');
  }

  const lengths = nonEmptySeqs.map((s) => s.length);
  const totalLen = lengths.reduce((a, b) => a + b, 0);
  const sample = nonEmptySeqs.join('').slice(0, 20000);

  let inferredAlphabet: 'dna' | 'rna' | 'protein' | 'mixed' = 'mixed';
  if (/^[ACGTN]+$/.test(sample)) inferredAlphabet = 'dna';
  else if (/^[ACGUN]+$/.test(sample)) inferredAlphabet = 'rna';
  else if (/^[ACDEFGHIKLMNPQRSTVWYBXZ*]+$/.test(sample)) inferredAlphabet = 'protein';

  let gcContentPercent: number | null = null;
  if (inferredAlphabet === 'dna' || inferredAlphabet === 'rna') {
    const gcCount = (sample.match(/[GC]/g) || []).length;
    gcContentPercent = Number(((gcCount / Math.max(1, sample.length)) * 100).toFixed(2));
  }

  return {
    format: 'fasta',
    dataProvenance: 'raw_uploaded_dataset',
    sequenceCount: nonEmptySeqs.length,
    inferredAlphabet,
    minLength: Math.min(...lengths),
    maxLength: Math.max(...lengths),
    meanLength: Number((totalLen / nonEmptySeqs.length).toFixed(1)),
    gcContentPercent,
    previewHeaders: headers.slice(0, 5),
  };
}

export function inspectTabular(content: string, format: 'csv' | 'tsv'): TabularInspectionResult {
  const delimiter = format === 'tsv' ? '\t' : ',';
  const lines = (content || '')
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error(`Invalid ${format.toUpperCase()}: expected a header row and at least one data row.`);
  }

  const headers = lines[0].split(delimiter).map((h) => h.trim().replace(/^"|"$/g, ''));
  if (headers.length === 0 || headers.some((h) => !h)) {
    throw new Error(`Invalid ${format.toUpperCase()}: empty column header detected.`);
  }

  const dataLines = lines.slice(1, 5001); // cap parsed rows at 5,000 for serverless safety
  const colValues: string[][] = headers.map(() => []);
  const previewRows: Array<Record<string, string>> = [];

  for (let r = 0; r < dataLines.length; r++) {
    const cells = dataLines[r].split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''));
    const rowObj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      const val = cells[c] ?? '';
      colValues[c].push(val);
      if (r < 5) rowObj[headers[c]] = val;
    }
    if (r < 5) previewRows.push(rowObj);
  }

  const columns = headers.map((name, idx) => {
    const vals = colValues[idx];
    const nonEmpty = vals.filter((v) => v !== '');
    const nums = nonEmpty.map(Number).filter((n) => Number.isFinite(n));
    const isNumeric = nonEmpty.length > 0 && nums.length === nonEmpty.length;

    return {
      name,
      nonEmptyCount: nonEmpty.length,
      missingCount: vals.length - nonEmpty.length,
      numericStats: isNumeric
        ? {
            min: Number(Math.min(...nums).toFixed(4)),
            max: Number(Math.max(...nums).toFixed(4)),
            mean: Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(4)),
          }
        : null,
    };
  });

  return {
    format,
    dataProvenance: 'raw_uploaded_dataset',
    rowCount: dataLines.length,
    columnCount: headers.length,
    columns: columns.slice(0, 50),
    previewRows,
  };
}

export function inspectBiologicalDataset(
  content: string,
  format: 'fasta' | 'csv' | 'tsv',
): DatasetInspectionResult {
  const bytes = Buffer.byteLength(content || '', 'utf8');
  if (bytes === 0) throw new Error('Dataset content is empty.');
  if (bytes > MAX_DATASET_BYTES) {
    throw new Error(`Dataset exceeds maximum allowed size (${MAX_DATASET_BYTES / (1024 * 1024)} MB).`);
  }
  if (format === 'fasta') return inspectFasta(content);
  if (format === 'csv' || format === 'tsv') return inspectTabular(content, format);
  throw new Error(`Unsupported dataset format: '${format}'. Supported: fasta, csv, tsv.`);
}
