/**
 * Privacy-safe real-time Usage & Quality Monitor for Nesteir ("Monitor Usage of my building").
 * Tracks query volume, latency (avg & p95), 15-agent citation verification rate, safety blocks,
 * topic distribution, user feedback signals (like/dislike/copy/regenerate), and the default
 * 8-stage engineering task lifecycle.
 */

import {
  DEFAULT_TASK_LIFECYCLE_STAGES,
  DEFAULT_TASK_PIPELINE_SUMMARY,
  type TaskLifecycleStageSpec,
} from './task-lifecycle.ts';

export type UsageInteractionAction =
  | 'like'
  | 'dislike'
  | 'copy'
  | 'regenerate'
  | 'download'
  | 'share';

export interface QueryUsageRecord {
  id: string;
  timestamp: string;
  endpoint: 'stream' | 'ask';
  questionPreview: string;
  topicCategory: string;
  latencyMs: number;
  statusCode: number;
  outcome: 'verified' | 'caution' | 'ungrounded' | 'safety_refusal' | 'error';
  citationsCount: number;
  agentStepsExecuted: number;
  modelStreamed: boolean;
  isGuest: boolean;
}

export interface InteractionUsageRecord {
  id: string;
  timestamp: string;
  action: UsageInteractionAction;
  conversationId?: string;
}

export interface UsageMonitorSnapshot {
  generatedAt: string;
  serverStartedAt: string;
  uptimeSeconds: number;
  pipelineSummary: string;
  defaultTaskLifecycle: readonly TaskLifecycleStageSpec[];
  kpis: {
    totalQueries: number;
    verifiedQueries: number;
    cautionQueries: number;
    ungroundedQueries: number;
    safetyRefusals: number;
    errorQueries: number;
    verificationRate: number;
    avgLatencyMs: number;
    p95LatencyMs: number;
    totalCitationsServed: number;
    modelStreamedQueries: number;
    fallbackSynthesizedQueries: number;
    helpfulRate: number | null;
  };
  interactions: Record<UsageInteractionAction, number>;
  topTopics: Array<{ topic: string; count: number }>;
  recentQueries: QueryUsageRecord[];
  recentInteractions: InteractionUsageRecord[];
}

interface InternalMonitorState {
  startedAtMs: number;
  startedAtIso: string;
  totalQueries: number;
  verifiedQueries: number;
  cautionQueries: number;
  ungroundedQueries: number;
  safetyRefusals: number;
  errorQueries: number;
  totalCitationsServed: number;
  modelStreamedQueries: number;
  fallbackSynthesizedQueries: number;
  latenciesMs: number[];
  topicCounts: Record<string, number>;
  interactions: Record<UsageInteractionAction, number>;
  recentQueries: QueryUsageRecord[];
  recentInteractions: InteractionUsageRecord[];
}

const MAX_RECENT = 100;
const MAX_LATENCY_WINDOW = 500;

function createFreshState(): InternalMonitorState {
  const now = new Date();
  return {
    startedAtMs: now.getTime(),
    startedAtIso: now.toISOString(),
    totalQueries: 0,
    verifiedQueries: 0,
    cautionQueries: 0,
    ungroundedQueries: 0,
    safetyRefusals: 0,
    errorQueries: 0,
    totalCitationsServed: 0,
    modelStreamedQueries: 0,
    fallbackSynthesizedQueries: 0,
    latenciesMs: [],
    topicCounts: {},
    interactions: {
      like: 0,
      dislike: 0,
      copy: 0,
      regenerate: 0,
      download: 0,
      share: 0,
    },
    recentQueries: [],
    recentInteractions: [],
  };
}

const globalRef = globalThis as unknown as {
  __nesteirUsageMonitorState?: InternalMonitorState;
};

function getState(): InternalMonitorState {
  if (!globalRef.__nesteirUsageMonitorState) {
    globalRef.__nesteirUsageMonitorState = createFreshState();
  }
  return globalRef.__nesteirUsageMonitorState;
}

export function classifyBiologyTopic(question: string, blocked = false): string {
  if (blocked) return 'Safety & Scope Guardrail';
  const q = (question || '').toLowerCase();
  if (/\b(experiment|control|controlled|replicate|qpcr|rt-qpcr|miqe|deseq2|fdr|protocol|screen)\b/.test(q)) {
    return 'Experimental Design & QC';
  }
  if (/\b(dna|chromosome|genome|nucleotide|helix|central\s+dogma|rna|mrna|transcription)\b/.test(q)) {
    return 'DNA, Genome & Transcription';
  }
  if (/\b(grow|divide|mitosis|meiosis|cell\s+cycle|tp53|p53|apoptosis|specialize|differentiation|epigenet|chromatin)\b/.test(q)) {
    return 'Cell Growth, Division & Differentiation';
  }
  if (/\b(mitochondria|atp|oxidative\s+phosphorylation|energy|krebs|glycolysis|insulin|glucose)\b/.test(q)) {
    return 'Bioenergetics & Metabolism';
  }
  if (/\b(scrna|single-cell|tabula\s+sapiens|harmony|pseudobulk|atlas)\b/.test(q)) {
    return 'Single-Cell Transcriptomics';
  }
  if (/\b(immune|t\s*cell|b\s*cell|pbmc|cd3d|ms4a1|facs|flow\s+cytometry|vaccine|antibod)\b/.test(q)) {
    return 'Immunology & Cell Profiling';
  }
  if (/\b(alphafold|plddt|esm-?2|protein|geneformer|scgpt|dnabert|crispr|cas9)\b/.test(q)) {
    return 'Proteins, CRISPR & Bio-Models';
  }
  return 'Core Human Biology';
}

function sanitizeQuestionPreview(raw: string): string {
  const cleaned = (raw || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '(empty query)';
  return cleaned.length > 96 ? `${cleaned.slice(0, 96)}...` : cleaned;
}

export function recordQueryUsage(input: {
  endpoint: 'stream' | 'ask';
  question: string;
  latencyMs: number;
  statusCode: number;
  outcome: QueryUsageRecord['outcome'];
  citationsCount?: number;
  agentStepsExecuted?: number;
  modelStreamed?: boolean;
  usedFallbackSynthesis?: boolean;
  isGuest?: boolean;
}): QueryUsageRecord {
  const state = getState();
  const safeLatency = Math.max(0, Math.round(input.latencyMs || 0));
  const blocked = input.outcome === 'safety_refusal';
  const topicCategory = classifyBiologyTopic(input.question, blocked);

  const record: QueryUsageRecord = {
    id: `qu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    endpoint: input.endpoint,
    questionPreview: sanitizeQuestionPreview(input.question),
    topicCategory,
    latencyMs: safeLatency,
    statusCode: input.statusCode,
    outcome: input.outcome,
    citationsCount: Math.max(0, input.citationsCount ?? 0),
    agentStepsExecuted: Math.max(0, input.agentStepsExecuted ?? 0),
    modelStreamed: Boolean(input.modelStreamed),
    isGuest: Boolean(input.isGuest),
  };

  state.totalQueries += 1;
  if (input.outcome === 'verified') state.verifiedQueries += 1;
  else if (input.outcome === 'caution') state.cautionQueries += 1;
  else if (input.outcome === 'ungrounded') state.ungroundedQueries += 1;
  else if (input.outcome === 'safety_refusal') state.safetyRefusals += 1;
  else state.errorQueries += 1;

  state.totalCitationsServed += record.citationsCount;
  if (input.modelStreamed) state.modelStreamedQueries += 1;
  if (input.usedFallbackSynthesis) state.fallbackSynthesizedQueries += 1;

  state.latenciesMs.push(safeLatency);
  if (state.latenciesMs.length > MAX_LATENCY_WINDOW) {
    state.latenciesMs.shift();
  }

  state.topicCounts[topicCategory] = (state.topicCounts[topicCategory] || 0) + 1;

  state.recentQueries.unshift(record);
  if (state.recentQueries.length > MAX_RECENT) {
    state.recentQueries.length = MAX_RECENT;
  }

  return record;
}

const VALID_ACTIONS = new Set<UsageInteractionAction>([
  'like',
  'dislike',
  'copy',
  'regenerate',
  'download',
  'share',
]);

export function isValidInteractionAction(val: unknown): val is UsageInteractionAction {
  return typeof val === 'string' && VALID_ACTIONS.has(val as UsageInteractionAction);
}

export function recordInteractionUsage(
  action: UsageInteractionAction,
  conversationId?: string,
): InteractionUsageRecord {
  const state = getState();
  state.interactions[action] = (state.interactions[action] || 0) + 1;

  const entry: InteractionUsageRecord = {
    id: `iu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    action,
    conversationId: conversationId ? conversationId.slice(0, 64) : undefined,
  };
  state.recentInteractions.unshift(entry);
  if (state.recentInteractions.length > MAX_RECENT) {
    state.recentInteractions.length = MAX_RECENT;
  }
  return entry;
}

function computePercentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function getUsageMonitorSnapshot(): UsageMonitorSnapshot {
  const state = getState();
  const nowMs = Date.now();
  const answeredQueries =
    state.verifiedQueries + state.cautionQueries + state.ungroundedQueries;
  const verificationRate =
    answeredQueries > 0
      ? Number(((state.verifiedQueries / answeredQueries) * 100).toFixed(1))
      : 100;

  const avgLatencyMs =
    state.latenciesMs.length > 0
      ? Math.round(
          state.latenciesMs.reduce((sum, v) => sum + v, 0) / state.latenciesMs.length,
        )
      : 0;
  const p95LatencyMs = computePercentile(state.latenciesMs, 95);

  const totalVotes = state.interactions.like + state.interactions.dislike;
  const helpfulRate =
    totalVotes > 0 ? Number(((state.interactions.like / totalVotes) * 100).toFixed(1)) : null;

  const topTopics = Object.entries(state.topicCounts)
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  return {
    generatedAt: new Date(nowMs).toISOString(),
    serverStartedAt: state.startedAtIso,
    uptimeSeconds: Math.max(0, Math.floor((nowMs - state.startedAtMs) / 1000)),
    pipelineSummary: DEFAULT_TASK_PIPELINE_SUMMARY,
    defaultTaskLifecycle: DEFAULT_TASK_LIFECYCLE_STAGES,
    kpis: {
      totalQueries: state.totalQueries,
      verifiedQueries: state.verifiedQueries,
      cautionQueries: state.cautionQueries,
      ungroundedQueries: state.ungroundedQueries,
      safetyRefusals: state.safetyRefusals,
      errorQueries: state.errorQueries,
      verificationRate,
      avgLatencyMs,
      p95LatencyMs,
      totalCitationsServed: state.totalCitationsServed,
      modelStreamedQueries: state.modelStreamedQueries,
      fallbackSynthesizedQueries: state.fallbackSynthesizedQueries,
      helpfulRate,
    },
    interactions: { ...state.interactions },
    topTopics,
    recentQueries: [...state.recentQueries.slice(0, 25)],
    recentInteractions: [...state.recentInteractions.slice(0, 25)],
  };
}

export function resetUsageMonitorForTests(): void {
  globalRef.__nesteirUsageMonitorState = createFreshState();
}
