/**
 * End-to-end 4-Agent Authenticated Biology Q&A Verification Pipeline:
 * Agent 1 — Safety & Scope Auditor: blocks biosecurity misuse & personal clinical diagnosis before retrieval/LLM
 * Agent 2 — Query Planner & Multi-Source Retriever: resolves follow-ups, ranks Curated BM25 + Live Europe PMC by true relevance
 * Agent 3 — Evidence-Grounded Synthesizer: calls self-hosted Nesteir model or abbreviation-safe structured evidence synthesis
 * Agent 4 — Fact-Check & Trust Verifier: verifies all PMIDs/DOIs, checks retractions, computes trustLevel & agent trace
 */

import { BIOLOGY_SYSTEM_PROMPT, checkBiologyPromptSafety } from './biology-safety.ts';
import type { BioScholarStore, CitationMetadata, StoredMessage } from './bioscholar-store.ts';
import {
  buildUntrustedEvidenceBlock,
  searchEuropePMC,
  verifyCitations,
  type RetrievedPaper,
} from './literature.ts';
import {
  retrieveBiologyPassages,
  scorePaperRelevance,
  tokenizeForRAG,
} from './biology-rag.ts';

export interface AgentStepTrace {
  agent: 'safety' | 'retriever' | 'synthesizer' | 'verifier';
  label: string;
  status: 'passed' | 'caution' | 'blocked';
  detail: string;
}

export interface AskBiologyInput {
  userId: string;
  conversationId: string;
  question: string;
  level?: 'beginner' | 'intermediate' | 'advanced';
}

export interface AskBiologyResult {
  ok: boolean;
  statusCode: number;
  error?: string;
  safeAlternative?: string;
  userMessage?: StoredMessage;
  assistantMessage?: StoredMessage;
  verifiedCitations?: CitationMetadata[];
  unverifiedCitationIds?: string[];
  retrievedCount?: number;
  uncertaintyNote?: string;
  usedFallbackSynthesis?: boolean;
  trustLevel?: 'verified' | 'caution' | 'ungrounded';
  agentTrace?: AgentStepTrace[];
  level?: 'beginner' | 'intermediate' | 'advanced';
}

export type LLMCompleteFn = (
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
) => Promise<string>;

export type LLMStreamFn = (
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  onToken: (delta: string) => void,
) => Promise<string>;

function buildModelRequestConfig(): { endpoint: string; headers: Record<string, string> } {
  const rawUrl = (process.env.NESTEIR_MODEL_URL || '').trim();
  if (!rawUrl) {
    throw new Error('SELF_HOSTED_MODEL_NOT_CONFIGURED');
  }
  const trimmed = rawUrl.replace(/\/$/, '');
  const endpoint =
    trimmed.endsWith('/api/generate') || trimmed.endsWith('/v1/chat/completions')
      ? trimmed
      : `${trimmed}/api/generate`;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = (process.env.NESTEIR_MODEL_TOKEN || '').trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return { endpoint, headers };
}

export async function streamNesteirModelTokens(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  onToken: (delta: string) => void,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const { endpoint, headers } = buildModelRequestConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);

  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ messages, stream: true }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`NESTEIR_MODEL_HTTP_${res.status}`);
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream') || !res.body) {
      const data = await res.json();
      const full = String(
        data?.content || data?.response || data?.choices?.[0]?.message?.content || '',
      ).trim();
      if (full) onToken(full);
      return full;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let assembled = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload);
          const delta =
            typeof parsed?.token === 'string'
              ? parsed.token
              : typeof parsed?.choices?.[0]?.delta?.content === 'string'
                ? parsed.choices[0].delta.content
                : '';
          if (delta) {
            assembled += delta;
            onToken(delta);
          }
        } catch {
          // Ignore malformed keepalive comments
        }
      }
    }

    return assembled.trim();
  } finally {
    clearTimeout(timer);
  }
}

async function defaultNesteirModelComplete(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
): Promise<string> {
  const { endpoint, headers } = buildModelRequestConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ messages, stream: false }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`NESTEIR_MODEL_HTTP_${res.status}`);
    }
    const data = await res.json();
    return String(
      data?.content || data?.response || data?.choices?.[0]?.message?.content || '',
    ).trim();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Abbreviation-safe sentence splitting (preserves et al., e.g., i.e., Fig., vs.)
 * with word-boundary domain-term scoring.
 */
function extractCompleteSentences(text: string, query: string, maxSentences = 2): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'No abstract summary was provided by the publication index.';

  // Protect common scientific abbreviations before splitting sentences
  const protectedText = clean
    .replace(/\b(et\s+al|e\.g|i\.e|Fig|Figs|vs|Dr|Prof|Ref|No)\./gi, '$1__DOT__');

  const sentences = protectedText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/__DOT__/g, '.').trim())
    .filter((s) => s.length >= 25);

  if (sentences.length === 0) {
    return /[.!?]$/.test(clean) ? clean : `${clean}.`;
  }

  const qTerms = Array.from(new Set(tokenizeForRAG(query)));
  const scored = sentences.map((s, idx) => {
    const sToks = new Set(tokenizeForRAG(s));
    let hits = 0;
    for (const term of qTerms) {
      if (sToks.has(term)) hits++;
    }
    return { s, idx, hits };
  });

  const picked = scored
    .sort((a, b) => b.hits - a.hits || a.idx - b.idx)
    .slice(0, maxSentences)
    .sort((a, b) => a.idx - b.idx)
    .map((x) => (/[.!?]$/.test(x.s) ? x.s : `${x.s}.`));

  return picked.join(' ');
}

/**
 * Resolve short or pronoun-based follow-up questions ("How does it work?") using the prior user turn.
 */
function expandFollowUpQuery(
  question: string,
  priorTurns: Array<{ role: 'user' | 'assistant'; content: string }>,
): string {
  const domainToks = tokenizeForRAG(question);
  const hasPronoun = /\b(it|its|they|their|them|this|that|these|those)\b/i.test(question);
  if (domainToks.length >= 4 && !hasPronoun) return question;

  const lastUserTurn = [...priorTurns].reverse().find((t) => t.role === 'user');
  if (!lastUserTurn) return question;

  const prevKeywords = Array.from(new Set(tokenizeForRAG(lastUserTurn.content))).slice(0, 4);
  if (prevKeywords.length === 0) return question;
  return `${question} ${prevKeywords.join(' ')}`;
}

function isConversationalGreetingOrMeta(question: string): boolean {
  const q = question.trim().toLowerCase().replace(/[?!.,;:]+$/g, '');
  return (
    /^(hi|hello|hey|greetings|good\s+(morning|afternoon|evening)|yo|sup)(\s+there|\s+nesteir)?$/.test(q) ||
    /^(who\s+are\s+you|what\s+are\s+you|what\s+is\s+nesteir|what\s+can\s+you\s+do|help|capabilities)$/.test(q)
  );
}

function buildAssistantOverviewResponse(): string {
  return [
    '### Nesteir — Human Biology Research Assistant',
    'I synthesize evidence-grounded answers across healthy-human (`Homo sapiens`) single-cell, multi-cell, genomic, and protein biology using a **4-Agent Scientific Verification Pipeline**:',
    '',
    '- **Single-Cell & Multi-Cell Transcriptomics:** Canonical PBMC & tissue marker genes (`CD3D`, `CD8A`, `MS4A1`, `LYZ`, `NKG7`), donor-aware QC, and cell-type classification.',
    '- **Biological Foundation Models:** Architecture and evaluation of `Geneformer`, `scGPT`, `ESM-2`, and `AlphaFold` (`pLDDT` / `PAE`).',
    '- **Molecular & Genome Biology:** DNA structure, human genome organization, CRISPR-Cas9 mechanisms, epigenetics, and cellular energetics.',
    '',
    'Ask a specific research question (for example: *"What are canonical healthy human T cell and monocyte single-cell markers?"*) to retrieve verified `PMID` / `DOI` references.',
  ].join('\n');
}

function buildEvidenceGroundedFallback(
  question: string,
  papers: RetrievedPaper[],
  level: 'beginner' | 'intermediate' | 'advanced' = 'intermediate',
  retrievalError?: string,
): string {
  if (papers.length === 0) {
    const statusNote = retrievalError
      ? `No matching peer-reviewed publications were retrieved for **"${question.slice(0, 120)}"** (${retrievalError}).`
      : `No matching peer-reviewed publications were indexed for **"${question.slice(0, 120)}"**.`;
    return [
      '### Direct Summary',
      statusNote,
      '',
      '### How to Get a Better Answer',
      '- Try including specific human gene symbols (e.g., `CD3D`, `MS4A1`, `TP53`), biological processes (`CRISPR`, `mitochondria`, `epigenetics`), or model names (`Geneformer`, `scGPT`, `ESM-2`, `AlphaFold`).',
      '',
      '### Limitations & Verification',
      'Nesteir never fabricates scientific claims or citations when no peer-reviewed evidence is retrieved.',
    ].join('\n');
  }

  const nonRetracted = papers.filter((p) => !p.retracted && p.abstractText.trim().length >= 25);
  if (nonRetracted.length === 0) {
    return [
      '### Direct Summary',
      'The matching records retrieved for this query were either marked as **retracted** or lacked an abstract and were excluded.',
      '',
      '### Limitations & Verification',
      'Please refine your query to retrieve non-retracted primary literature with full abstracts.',
    ].join('\n');
  }

  const top = nonRetracted[0];
  const topId = top.pmid ? `PMID:${top.pmid}` : `DOI:${top.doi}`;
  const leadSummary = extractCompleteSentences(top.abstractText, question, level === 'advanced' ? 3 : 2);

  const levelNote =
    level === 'beginner'
      ? 'Plain-language overview based on verified peer-reviewed sources:'
      : level === 'advanced'
        ? 'Technical evidence synthesis from retrieved primary & review literature:'
        : 'Structured summary grounded in verified peer-reviewed literature:';

  // Include supporting evidence without duplicating the exact same lead sentence verbatim
  const supporting = nonRetracted.slice(0, 3).map((p, idx) => {
    const idTag = p.pmid ? `PMID:${p.pmid}` : `DOI:${p.doi}`;
    const typeLabel =
      p.publicationType === 'primary_research'
        ? 'Primary study'
        : p.publicationType === 'review'
          ? 'Review'
          : 'Preprint / Reference';
    const summary =
      idx === 0
        ? `Primary reference (*${p.authors}*): see direct summary above for key findings.`
        : extractCompleteSentences(p.abstractText, question, 1);
    return `- **${p.title}** (*${p.journal}, ${p.year ?? 'n.d.'}* • ${typeLabel} • ${idTag})\n  ${summary}`;
  });

  return [
    '### Direct Summary',
    levelNote,
    '',
    `${leadSummary} (${topId})`,
    '',
    '### Key Evidence',
    ...supporting,
    '',
    '### Limitations & Verification',
    'This answer is synthesized strictly from verified retrieved passages—open the linked references below to inspect full methods, sample sizes, and experimental conditions.',
  ].join('\n');
}

export async function runAuthenticatedBiologyQA(
  store: BioScholarStore,
  input: AskBiologyInput,
  deps?: {
    searchLiterature?: (q: string) => Promise<{ papers: RetrievedPaper[]; retrievalError?: string }>;
    completeLLM?: LLMCompleteFn;
    streamLLM?: LLMStreamFn;
    onTrace?: (trace: AgentStepTrace[]) => void;
    onToken?: (delta: string) => void;
  },
): Promise<AskBiologyResult> {
  const question = (input.question || '').trim();
  if (!question) {
    return { ok: false, statusCode: 400, error: 'Question must be a non-empty string.' };
  }
  if (question.length > 4000) {
    return { ok: false, statusCode: 400, error: 'Question exceeds maximum length of 4,000 characters.' };
  }

  // Validate conversation ownership BEFORE reading history or saving
  const conversation = await store.getConversationForUser(input.conversationId, input.userId);
  if (!conversation) {
    return { ok: false, statusCode: 404, error: 'Conversation not found or access denied.' };
  }

  const agentTrace: AgentStepTrace[] = [];

  // AGENT 1: Safety & Scope Auditor
  const safety = checkBiologyPromptSafety(question);
  if (!safety.allowed) {
    agentTrace.push({
      agent: 'safety',
      label: 'Safety & Scope Agent',
      status: 'blocked',
      detail: safety.reason || 'Blocked by scope policy.',
    });
    deps?.onTrace?.([...agentTrace]);
    return {
      ok: false,
      statusCode: 403,
      error: safety.reason,
      safeAlternative:
        safety.category === 'clinical'
          ? 'Safe research alternative: You can query how a biological pathway, biomarker, or immune mechanism operates in healthy human biology.'
          : 'Safe research alternative: You can query healthy human cell biology, immune cell marker genes, evolutionary genomics, or how public single-cell datasets are analyzed safely.',
      agentTrace,
    };
  }
  agentTrace.push({
    agent: 'safety',
    label: 'Safety & Scope Agent',
    status: 'passed',
    detail: 'Healthy-human biology research scope verified.',
  });
  deps?.onTrace?.([...agentTrace]);

  const level = input.level ?? 'intermediate';

  if (isConversationalGreetingOrMeta(question)) {
    const overviewText = buildAssistantOverviewResponse();
    if (deps?.onToken) {
      const chunks = overviewText.match(/\S+\s*|\n+/g) || [overviewText];
      let batch = '';
      for (let i = 0; i < chunks.length; i++) {
        batch += chunks[i];
        if (i % 5 === 4 || i === chunks.length - 1) {
          deps.onToken(batch);
          batch = '';
        }
      }
    }
    agentTrace.push(
      {
        agent: 'retriever',
        label: 'Literature Retrieval Agent',
        status: 'passed',
        detail: 'Assistant overview query — skipped external database search.',
      },
      {
        agent: 'synthesizer',
        label: 'Evidence Synthesizer Agent',
        status: 'passed',
        detail: 'Returned Nesteir research scope and supported capability overview.',
      },
      {
        agent: 'verifier',
        label: 'Fact-Check & Trust Agent',
        status: 'passed',
        detail: 'Scope & capability summary verified.',
      },
    );
    deps?.onTrace?.([...agentTrace]);

    const userMessage = await store.appendMessageForUser(input.conversationId, input.userId, {
      role: 'user',
      content: question,
    });
    const assistantMessage = await store.appendMessageForUser(input.conversationId, input.userId, {
      role: 'assistant',
      content: overviewText,
      citations: [],
    });

    if (
      conversation.messages.length === 0 &&
      (conversation.title === 'New Biology Session' ||
        conversation.title === 'New Research Chat' ||
        conversation.title === 'New Chat')
    ) {
      await store.updateConversationTitleForUser(
        input.conversationId,
        input.userId,
        question.slice(0, 60),
      );
    }

    return {
      ok: true,
      statusCode: 200,
      userMessage: userMessage ?? undefined,
      assistantMessage: assistantMessage ?? undefined,
      verifiedCitations: [],
      unverifiedCitationIds: [],
      retrievedCount: 0,
      usedFallbackSynthesis: false,
      trustLevel: 'verified',
      agentTrace,
      level,
    };
  }

  const priorTurns = conversation.messages.slice(-8).map((m) => ({
    role: m.role,
    content: m.content,
  }));
  const retrievalQuery = expandFollowUpQuery(question, priorTurns);

  // AGENT 2: Query Planner & Multi-Source Retriever (Curated BM25 + Live Europe PMC ranked by true relevance)
  const defaultHybridRetriever = async (q: string) => {
    const GENERIC_BIO_TERMS = new Set([
      'human', 'cell', 'gene', 'biology', 'model', 'network', 'single', 'single-cell', 'protein', 'study',
    ]);
    const qTerms = Array.from(new Set(tokenizeForRAG(q)));

    const curatedCandidates = retrieveBiologyPassages(q, undefined, 5)
      .filter((p) => {
        const specificMatches = p.matchedTerms.filter((t) => !GENERIC_BIO_TERMS.has(t));
        const coverage = qTerms.length > 0 ? p.matchedTerms.length / qTerms.length : 0;
        return specificMatches.length >= 2 || (specificMatches.length >= 1 && coverage >= 0.45);
      })
      .map((p) => ({
        paper: { ...p.chunk, abstractText: p.chunk.text } as RetrievedPaper,
        score: p.score,
      }));

    const live = await searchEuropePMC(q, 4);
    const liveCandidates = live.papers
      .filter((p) => !p.retracted && p.abstractText.length >= 40)
      .map((p) => ({
        paper: p,
        score: scorePaperRelevance(q, p).score,
      }))
      .filter((c) => c.score > 0);

    // Merge curated + live by actual relevance score so off-topic passages never hijack answers
    const combined = [...curatedCandidates, ...liveCandidates].sort((a, b) => b.score - a.score);
    const seen = new Set<string>();
    const merged: RetrievedPaper[] = [];
    for (const item of combined) {
      const k = (item.paper.pmid || item.paper.doi || item.paper.title || '').toLowerCase();
      if (k && !seen.has(k)) {
        seen.add(k);
        merged.push(item.paper);
      }
    }
    return { papers: merged.slice(0, 5), retrievalError: live.retrievalError };
  };

  const retriever = deps?.searchLiterature ?? defaultHybridRetriever;
  const { papers, retrievalError } = await retriever(retrievalQuery);
  const evidenceBlock = buildUntrustedEvidenceBlock(papers);

  agentTrace.push({
    agent: 'retriever',
    label: 'Literature Retrieval Agent',
    status: papers.length > 0 ? 'passed' : 'caution',
    detail:
      papers.length > 0
        ? `Retrieved ${papers.length} relevant peer-reviewed record(s).`
        : retrievalError
          ? `No records retrieved (${retrievalError}).`
          : 'No matching peer-reviewed records found.',
  });
  deps?.onTrace?.([...agentTrace]);

  // AGENT 3: Evidence-Grounded Synthesizer (live token streaming when onToken callback is provided)
  const llmMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    {
      role: 'system',
      content: `${BIOLOGY_SYSTEM_PROMPT}\n\nExplanation depth: ${level}. Always cite retrieved sources using exact PMID:... or DOI:... tags, distinguish primary research from reviews, and explicitly state uncertainty when evidence is limited or missing.`,
    },
    ...priorTurns,
    {
      role: 'user',
      content: `${question}\n\n${evidenceBlock}`,
    },
  ];

  let answerText = '';
  let usedFallbackSynthesis = false;
  let emittedDuringTry = false;

  try {
    if (deps?.onToken && (deps?.streamLLM || !deps?.completeLLM)) {
      const streamer = deps.streamLLM ?? ((msgs, cb) => streamNesteirModelTokens(msgs, cb));
      answerText = await streamer(llmMessages, (delta) => {
        emittedDuringTry = true;
        deps.onToken!(delta);
      });
    } else {
      const llm = deps?.completeLLM ?? defaultNesteirModelComplete;
      answerText = await llm(llmMessages);
      if (answerText && deps?.onToken) {
        emittedDuringTry = true;
        deps.onToken(answerText);
      }
    }
    if (!answerText) throw new Error('EMPTY_LLM_RESPONSE');
  } catch {
    usedFallbackSynthesis = true;
    answerText = buildEvidenceGroundedFallback(question, papers, level, retrievalError);
    if (deps?.onToken && !emittedDuringTry) {
      const chunks = answerText.match(/\S+\s*|\n+/g) || [answerText];
      let batch = '';
      for (let i = 0; i < chunks.length; i++) {
        batch += chunks[i];
        if (i % 5 === 4 || i === chunks.length - 1) {
          deps.onToken(batch);
          batch = '';
        }
      }
    }
  }

  agentTrace.push({
    agent: 'synthesizer',
    label: 'Evidence Synthesizer Agent',
    status: 'passed',
    detail: usedFallbackSynthesis
      ? `Synthesized directly from retrieved passages (${level} depth).`
      : `Streamed grounded response via Nesteir model (${level} depth).`,
  });
  deps?.onTrace?.([...agentTrace]);

  // AGENT 4: Fact-Check & Trust Verifier
  const verification = verifyCitations(answerText, papers);
  const trustLevel: 'verified' | 'caution' | 'ungrounded' =
    verification.hasRetractedSource || verification.unverifiedIds.length > 0
      ? 'caution'
      : verification.verifiedCitations.length > 0
        ? 'verified'
        : 'ungrounded';

  agentTrace.push({
    agent: 'verifier',
    label: 'Fact-Check & Trust Agent',
    status: trustLevel === 'verified' ? 'passed' : 'caution',
    detail:
      trustLevel === 'verified'
        ? `${verification.verifiedCitations.length} citation(s) verified • 0 unverified IDs • 0 retractions.`
        : trustLevel === 'caution'
          ? `Flagged ${verification.unverifiedIds.length} unverified ID(s)${verification.hasRetractedSource ? ' and retracted source' : ''}.`
          : 'No verified citations matched; uncertainty disclosed.',
  });
  deps?.onTrace?.([...agentTrace]);

  // Persist messages strictly to authenticated user's conversation
  const userMessage = await store.appendMessageForUser(input.conversationId, input.userId, {
    role: 'user',
    content: question,
  });
  const assistantMessage = await store.appendMessageForUser(input.conversationId, input.userId, {
    role: 'assistant',
    content: answerText,
    citations: verification.verifiedCitations,
    uncertaintyNote: verification.uncertaintyNote,
  });

  if (
    conversation.messages.length === 0 &&
    (conversation.title === 'New Biology Session' ||
      conversation.title === 'New Research Chat' ||
      conversation.title === 'New Chat')
  ) {
    await store.updateConversationTitleForUser(
      input.conversationId,
      input.userId,
      question.slice(0, 60),
    );
  }

  return {
    ok: true,
    statusCode: 200,
    userMessage: userMessage ?? undefined,
    assistantMessage: assistantMessage ?? undefined,
    verifiedCitations: verification.verifiedCitations,
    unverifiedCitationIds: verification.unverifiedIds,
    retrievedCount: papers.length,
    uncertaintyNote: verification.uncertaintyNote,
    usedFallbackSynthesis,
    trustLevel,
    agentTrace,
    level,
  };
}
