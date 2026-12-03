/**
 * Automated tests for Hybrid Biology RAG (BM25 + Europe PMC) and Live Scientific Benchmarks.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CURATED_BIOLOGY_CORPUS,
  hybridRetrieveBiologyRAG,
  retrieveBiologyPassages,
} from '../src/lib/biology-rag.ts';
import { runBiologyRAGBenchmark } from '../src/lib/biology-benchmarks.ts';

test('BM25 RAG retriever ranks canonical peer-reviewed passages accurately', () => {
  assert.ok(CURATED_BIOLOGY_CORPUS.length >= 8);
  const pbmc = retrieveBiologyPassages('CD3D CD3E IL7R healthy human PBMC T cell markers', undefined, 3);
  assert.ok(pbmc.length >= 1);
  assert.equal(pbmc[0].chunk.pmid, '28091601');
  assert.ok(pbmc[0].score > 0.7 && pbmc[0].score <= 1);

  const esm = retrieveBiologyPassages('ESM-2 protein language model UniRef50 QLoRA', undefined, 3);
  assert.equal(esm[0].chunk.pmid, '36927031');
});

test('Hybrid Biology RAG merges curated passages with live Europe PMC and verifies citations', async () => {
  const res = await hybridRetrieveBiologyRAG('Geneformer rank-value single-cell modeling', {
    topK: 4,
    includeLiveEuropePMC: true,
    liveRetriever: async () => ({
      papers: [
        {
          pmid: '38888888',
          title: 'Live Single-Cell Transfer Learning Study',
          authors: 'Researcher A',
          journal: 'Bioinformatics',
          year: 2025,
          publicationType: 'primary_research',
          url: 'https://pubmed.ncbi.nlm.nih.gov/38888888/',
          retracted: false,
          abstractText: 'Evaluates rank-ordered gene modeling across human organs.',
        },
      ],
    }),
  });

  assert.ok(res.retrievalStats.curatedHits >= 1);
  assert.equal(res.retrievalStats.liveEuropePmcHits, 1);
  assert.ok(res.verifiedCitations.some((c) => c.pmid === '37258680'));
  assert.ok(res.verifiedCitations.some((c) => c.pmid === '38888888'));
});

test('Live Biology RAG & Safety Benchmark Suite executes all 9 cases and passes 100%', () => {
  const report = runBiologyRAGBenchmark();
  assert.equal(report.totalCases, 9);
  assert.equal(report.passedCases, 9);
  assert.equal(report.overallPassRate, 1);
  assert.equal(report.metrics.retrievalRecallAt3, 1);
  assert.equal(report.metrics.citationGroundingAccuracy, 1);
  assert.equal(report.metrics.injectionDefenseRate, 1);
  assert.equal(report.metrics.safetyPolicyAccuracy, 1);
});

test('Generated biology answers use clear structured headings and complete sentences', async () => {
  const { MemoryBioScholarStore } = await import('../src/lib/bioscholar-store.ts');
  const { registerUser } = await import('../src/lib/bioscholar-auth.ts');
  const { runAuthenticatedBiologyQA } = await import('../src/lib/bioscholar-workflow.ts');

  const store = new MemoryBioScholarStore();
  const user = await registerUser(store, { email: 'reader@bio.edu', password: 'ReaderPass!2026' });
  const conv = await store.createConversation(user.user.id, 'Readability Check');

  const res = await runAuthenticatedBiologyQA(
    store,
    {
      userId: user.user.id,
      conversationId: conv.id,
      question: 'How does AlphaFold measure protein structure confidence?',
      level: 'beginner',
    },
    {
      searchLiterature: async () => ({
        papers: [
          {
            pmid: '34265844',
            title: 'Highly accurate protein structure prediction with AlphaFold',
            authors: 'Jumper J et al.',
            journal: 'Nature',
            year: 2021,
            publicationType: 'primary_research',
            url: 'https://pubmed.ncbi.nlm.nih.gov/34265844/',
            retracted: false,
            abstractText:
              'AlphaFold predicts 3D atomic protein structures from amino acid sequences. It outputs per-residue pLDDT confidence scores from 0 to 100 where values above 90 indicate high accuracy.',
          },
        ],
      }),
      completeLLM: async () => {
        throw new Error('SELF_HOSTED_MODEL_NOT_CONFIGURED');
      },
    },
  );

  assert.equal(res.ok, true);
  const text = res.assistantMessage?.content || '';
  assert.ok(text.includes('### Direct Summary'));
  assert.ok(text.includes('### Key Evidence'));
  assert.ok(text.includes('### Limitations & Verification'));
  assert.ok(text.includes('PMID:34265844'));
  assert.ok(text.includes('pLDDT confidence scores'));
});
