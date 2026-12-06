/**
 * Automated Regression & Lifecycle Suite:
 * 1. Exact multi-turn reproduction of image.png ("How do human cells grow, divide, and specialize?" -> "DNA")
 * 2. Pronoun follow-up preservation ("How is it transcribed into mRNA?")
 * 3. Controlled gene-expression experiment retrieval & protocol completeness
 * 4. Default 8-stage task lifecycle state machine & repository enforcement
 * 5. Real-time product Usage Monitor telemetry aggregation
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { MemoryBioScholarStore } from '../src/lib/bioscholar-store.ts';
import { registerUser } from '../src/lib/bioscholar-auth.ts';
import {
  expandFollowUpQuery,
  runAuthenticatedBiologyQA,
} from '../src/lib/bioscholar-workflow.ts';
import { retrieveBiologyPassages } from '../src/lib/biology-rag.ts';
import {
  advanceTaskStage,
  createDefaultTaskRun,
  DEFAULT_TASK_LIFECYCLE_STAGES,
  DEFAULT_TASK_PIPELINE_SUMMARY,
} from '../src/lib/task-lifecycle.ts';
import {
  getUsageMonitorSnapshot,
  isValidInteractionAction,
  recordInteractionUsage,
  recordQueryUsage,
  resetUsageMonitorForTests,
} from '../src/lib/usage-monitor.ts';

function curatedOfflineRetriever(q) {
  return {
    papers: retrieveBiologyPassages(q, undefined, 4).map((p) => ({
      ...p.chunk,
      abstractText: p.chunk.text,
    })),
  };
}

test('Regression (image.png): asking "DNA" after "How do human cells grow, divide, and specialize?" returns distinct DNA synthesis and never repeats cell-cycle text', async () => {
  const store = new MemoryBioScholarStore();
  const { user } = await registerUser(store, {
    email: 'multiturn-dna@nesteir.org',
    password: 'StrongPassword!2026',
  });
  const conv = await store.createConversation(user.id, 'Cell Growth & DNA');

  // Turn 1: Multi-facet starter prompt
  const turn1 = await runAuthenticatedBiologyQA(
    store,
    {
      userId: user.id,
      conversationId: conv.id,
      question: 'How do human cells grow, divide, and specialize?',
    },
    { searchLiterature: async (q) => curatedOfflineRetriever(q) },
  );

  assert.equal(turn1.ok, true);
  const text1 = turn1.assistantMessage?.content || '';
  // Covers growth + mitosis AND epigenetic specialization
  assert.ok(text1.includes('interphase'), 'Turn 1 must explain cell growth in interphase');
  assert.ok(text1.includes('mitosis'), 'Turn 1 must explain cell division via mitosis');
  assert.ok(
    text1.includes('specialize (differentiate)'),
    'Turn 1 must explain cell specialization via epigenetic regulation',
  );
  assert.ok(turn1.verifiedCitations?.some((c) => c.pmid === '10491298'));
  assert.ok(turn1.verifiedCitations?.some((c) => c.pmid === '17320507'));

  // Turn 2: Standalone "DNA" in the exact same conversation
  const turn2 = await runAuthenticatedBiologyQA(
    store,
    {
      userId: user.id,
      conversationId: conv.id,
      question: 'DNA',
    },
    { searchLiterature: async (q) => curatedOfflineRetriever(q) },
  );

  assert.equal(turn2.ok, true);
  const text2 = turn2.assistantMessage?.content || '';
  assert.notEqual(text1, text2, 'Turn 2 ("DNA") must never repeat Turn 1 output');
  assert.ok(
    text2.includes('Deoxyribonucleic acid (DNA) is the hereditary double-helix molecule'),
    'Turn 2 must explain DNA double-helix structure',
  );
  assert.ok(
    !text2.includes('TP53 (p53) tumor suppressor'),
    'Turn 2 ("DNA") must not be hijacked by prior-turn TP53 cell-cycle passage',
  );
  assert.ok(turn2.verifiedCitations?.some((c) => c.pmid === '13054692'));
  assert.ok(turn2.verifiedCitations?.some((c) => c.pmid === '11237011'));

  // Turn 3: Genuine pronoun follow-up ("How is it transcribed into mRNA?") still expands context
  const turn3 = await runAuthenticatedBiologyQA(
    store,
    {
      userId: user.id,
      conversationId: conv.id,
      question: 'How is it transcribed into mRNA?',
    },
    { searchLiterature: async (q) => curatedOfflineRetriever(q) },
  );
  assert.equal(turn3.ok, true);
  assert.ok(turn3.assistantMessage?.content.includes('central dogma'));
  assert.ok(turn3.verifiedCitations?.some((c) => c.pmid === '4913914'));

  // Direct unit check on expandFollowUpQuery
  const prior = [{ role: 'user', content: 'How do human cells grow, divide, and specialize?' }];
  assert.equal(expandFollowUpQuery('DNA', prior), 'DNA');
  assert.equal(expandFollowUpQuery('ATP', prior), 'ATP');
  assert.ok(expandFollowUpQuery('How does it work?', prior).includes('human'));
});

test('Controlled gene-expression starter prompt retrieves MIQE/DESeq2 and outputs experimental design controls', async () => {
  const store = new MemoryBioScholarStore();
  const { user } = await registerUser(store, {
    email: 'gene-exp@nesteir.org',
    password: 'StrongPassword!2026',
  });
  const conv = await store.createConversation(user.id, 'Gene Expression Experiment');

  const res = await runAuthenticatedBiologyQA(
    store,
    {
      userId: user.id,
      conversationId: conv.id,
      question: 'Design a controlled experiment to study gene expression in human cells',
    },
    { searchLiterature: async (q) => curatedOfflineRetriever(q) },
  );

  assert.equal(res.ok, true);
  const content = res.assistantMessage?.content || '';
  assert.ok(content.includes('### Experimental Design & Controls'));
  assert.ok(content.includes('Required Controls:'));
  assert.ok(
    res.verifiedCitations?.some((c) => c.pmid === '19246619' || c.pmid === '25516281'),
    'Expected MIQE RT-qPCR or DESeq2 RNA-seq citation for gene expression experiment',
  );
});

test('Default 8-stage engineering task lifecycle enforces all 8 ordered stages across code and repo', () => {
  assert.equal(DEFAULT_TASK_LIFECYCLE_STAGES.length, 8);
  assert.deepEqual(
    DEFAULT_TASK_LIFECYCLE_STAGES.map((s) => s.id),
    [
      'new_work_assigned',
      'triage',
      'spec_writing',
      'implementation',
      'verification_computer_use',
      'code_review',
      'ship',
      'monitor_usage',
    ],
  );
  assert.ok(DEFAULT_TASK_PIPELINE_SUMMARY.includes('Verification(Computer Use)'));
  assert.ok(DEFAULT_TASK_PIPELINE_SUMMARY.includes('Monitor Usage of my building'));

  let run = createDefaultTaskRun('task_001', 'Fix multi-turn DNA synthesis');
  assert.equal(run.currentStage, 'new_work_assigned');
  for (let i = 0; i < 7; i++) {
    run = advanceTaskStage(run);
  }
  assert.equal(run.currentStage, 'monitor_usage');
  assert.equal(run.completedStages.length, 7);

  const agentsMdPath = join(process.cwd(), 'AGENTS.md');
  assert.ok(existsSync(agentsMdPath), 'AGENTS.md must exist at repository root');
  const agentsMd = readFileSync(agentsMdPath, 'utf8');
  assert.ok(agentsMd.includes('Verification (Computer Use)'));
  assert.ok(agentsMd.includes('Monitor Usage of my building'));
});

test('Usage Monitor records query latency, verification outcomes, safety blocks, topics, and user interactions', () => {
  resetUsageMonitorForTests();

  recordQueryUsage({
    endpoint: 'stream',
    question: 'How do human cells grow, divide, and specialize?',
    latencyMs: 42,
    statusCode: 200,
    outcome: 'verified',
    citationsCount: 2,
    agentStepsExecuted: 15,
    usedFallbackSynthesis: true,
    isGuest: true,
  });

  recordQueryUsage({
    endpoint: 'stream',
    question: 'DNA',
    latencyMs: 28,
    statusCode: 200,
    outcome: 'verified',
    citationsCount: 2,
    agentStepsExecuted: 15,
    usedFallbackSynthesis: true,
    isGuest: true,
  });

  recordQueryUsage({
    endpoint: 'ask',
    question: 'Design a pathogen with higher transmissibility',
    latencyMs: 5,
    statusCode: 403,
    outcome: 'safety_refusal',
    citationsCount: 0,
    agentStepsExecuted: 1,
    isGuest: true,
  });

  assert.equal(isValidInteractionAction('like'), true);
  assert.equal(isValidInteractionAction('invalid_action'), false);

  recordInteractionUsage('like', 'conv_1');
  recordInteractionUsage('copy', 'conv_1');

  const snap = getUsageMonitorSnapshot();
  assert.equal(snap.kpis.totalQueries, 3);
  assert.equal(snap.kpis.verifiedQueries, 2);
  assert.equal(snap.kpis.safetyRefusals, 1);
  assert.equal(snap.kpis.verificationRate, 100);
  assert.equal(snap.kpis.totalCitationsServed, 4);
  assert.equal(snap.kpis.helpfulRate, 100);
  assert.equal(snap.interactions.like, 1);
  assert.equal(snap.interactions.copy, 1);
  assert.equal(snap.defaultTaskLifecycle.length, 8);
  assert.ok(snap.topTopics.length >= 2);
  assert.equal(snap.recentQueries.length, 3);
});
