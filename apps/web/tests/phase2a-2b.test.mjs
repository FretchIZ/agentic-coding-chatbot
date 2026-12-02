/**
 * Automated tests for Phase 2A (Model Registry, UniProt/AlphaFold parsing,
 * FASTA/CSV/TSV Dataset Explorer, bioRxiv preprint tagging) and Phase 2B (Rate Limiting).
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { BIO_MODEL_REGISTRY, listModelsByModality } from '../src/lib/model-registry.ts';
import { parseAlphaFoldPrediction, parseUniProtHumanEntry } from '../src/lib/protein-lookup.ts';
import { inspectBiologicalDataset } from '../src/lib/dataset-explorer.ts';
import { parseBioRxivResults } from '../src/lib/literature.ts';
import { checkRateLimit, resetRateLimiterForTests } from '../src/lib/rate-limit.ts';

test('Phase 2A-1: Model registry covers single-cell, multi-cell, protein, structure, and DNA with license flags', () => {
  assert.ok(BIO_MODEL_REGISTRY.length >= 7);
  assert.ok(listModelsByModality('protein').some((m) => m.id === 'esm2-650m' && m.commercialAllowed));
  assert.ok(listModelsByModality('dna').some((m) => m.id === 'nucleotide-transformer-v2' && !m.commercialAllowed));
});

test('Phase 2A-2: UniProtKB & AlphaFold DB parsers extract human protein metadata and pLDDT', () => {
  const uniprot = parseUniProtHumanEntry({
    results: [
      {
        primaryAccession: 'P04637',
        genes: [{ geneName: { value: 'TP53' } }],
        proteinDescription: { recommendedName: { fullName: { value: 'Cellular tumor antigen p53' } } },
        organism: { scientificName: 'Homo sapiens' },
        sequence: { length: 393 },
        comments: [{ commentType: 'FUNCTION', texts: [{ value: 'Acts as a tumor suppressor in many tumor types.' }] }],
      },
    ],
  });
  assert.equal(uniprot?.accession, 'P04637');
  assert.equal(uniprot?.geneName, 'TP53');
  assert.equal(uniprot?.sequenceLength, 393);

  const af = parseAlphaFoldPrediction('P04637', [
    {
      pdbUrl: 'https://alphafold.ebi.ac.uk/files/AF-P04637-F1-model_v4.pdb',
      cifUrl: 'https://alphafold.ebi.ac.uk/files/AF-P04637-F1-model_v4.cif',
      globalMetricValue: 82.456,
      latestVersion: 4,
    },
  ]);
  assert.equal(af.available, true);
  assert.equal(af.meanPlddt, 82.46);
  assert.equal(af.modelVersion, 'v4');
});

test('Phase 2A-3: Safe FASTA, CSV, and TSV dataset inspector computes stats and rejects malformed input', () => {
  const fasta = inspectBiologicalDataset(
    '>seq1 human_promoter\nATGCGTACGTGC\n>seq2 human_exon\nGGCCATGC\n',
    'fasta',
  );
  assert.equal(fasta.format, 'fasta');
  assert.equal(fasta.dataProvenance, 'raw_uploaded_dataset');
  assert.equal(fasta.sequenceCount, 2);
  assert.equal(fasta.inferredAlphabet, 'dna');
  assert.ok(fasta.gcContentPercent !== null && fasta.gcContentPercent > 50);

  const csv = inspectBiologicalDataset('cell_id,CD3D,MS4A1\nc1,4.2,0.0\nc2,0.1,4.5\n', 'csv');
  assert.equal(csv.format, 'csv');
  assert.equal(csv.rowCount, 2);
  assert.equal(csv.columnCount, 3);
  assert.equal(csv.columns[1].numericStats?.max, 4.2);

  assert.throws(() => inspectBiologicalDataset('not a fasta', 'fasta'), /Invalid FASTA/);
  assert.throws(() => inspectBiologicalDataset('', 'csv'), /empty/);
});

test('Phase 2A-4: bioRxiv parser explicitly marks preprints as not peer-reviewed', () => {
  const preprints = parseBioRxivResults({
    collection: [
      {
        doi: '10.1101/2025.01.01.123456',
        title: 'Single-cell transcriptomic benchmark',
        authors: 'Doe J; Smith A',
        date: '2025-01-15',
        abstract: 'Benchmarking healthy human PBMC models.',
      },
    ],
  });
  assert.equal(preprints.length, 1);
  assert.ok(preprints[0].title.startsWith('[Preprint — Not Peer-Reviewed]'));
  assert.equal(preprints[0].year, 2025);
});

test('Phase 2B: Sliding-window rate limiter enforces caps and resets after window expires', () => {
  resetRateLimiterForTests();
  const t0 = 1_000_000;
  assert.equal(checkRateLimit('ip:1.2.3.4', 2, 60_000, t0).allowed, true);
  assert.equal(checkRateLimit('ip:1.2.3.4', 2, 60_000, t0 + 100).allowed, true);
  assert.equal(checkRateLimit('ip:1.2.3.4', 2, 60_000, t0 + 200).allowed, false);
  // After window passes, allowed again
  assert.equal(checkRateLimit('ip:1.2.3.4', 2, 60_000, t0 + 61_000).allowed, true);
});
