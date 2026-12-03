/**
 * End-to-end authenticated Biology Q&A workflow:
 * 1. Enforce conversation ownership for the authenticated user
 * 2. Run independent biological safety check (before LLM)
 * 3. Retrieve reputable scientific literature (Europe PMC / PubMed)
 * 4. Treat retrieved abstracts strictly as untrusted data (never system instructions)
 * 5. Call self-hosted Nesteir foundation model or structured evidence-grounded synthesis fallback
 * 6. Verify all cited PMIDs/DOIs against retrieved publications + emit uncertainty note
 * 7. Persist user & assistant messages with citation metadata to user's private conversation
 */

import { BIOLOGY_SYSTEM_PROMPT, checkBiologyPromptSafety } from './biology-safety.ts';
import type { BioScholarStore, CitationMetadata, StoredMessage } from './bioscholar-store.ts';
import {
  buildUntrustedEvidenceBlock,
  searchEuropePMC,
  verifyCitations,
  type RetrievedPaper,
} from './literature.ts';
import { retrieveBiologyPassages } from './biology-rag.ts';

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
}

export type LLMCompleteFn = (messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>) => Promise<string>;

async function defaultNesteirModelComplete(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
): Promise<string> {
  const modelUrl = process.env.NESTEIR_MODEL_URL;
  if (!modelUrl) {
    throw new Error('SELF_HOSTED_MODEL_NOT_CONFIGURED');
  }
  const res = await fetch(`${modelUrl.replace(/\/$/, '')}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages }),
  });
  if (!res.ok) {
    throw new Error(`NESTEIR_MODEL_HTTP_${res.status}`);
  }
  const data = await res.json();
  return String(data?.content || data?.response || '').trim();
}

function extractCompleteSentences(text: string, query: string, maxSentences = 2): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'No abstract summary was provided by the publication index.';

  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25);

  if (sentences.length === 0) {
    return clean.endsWith('.') ? clean : `${clean}.`;
  }

  const qTerms = new Set(
    query
      .toLowerCase()
      .replace(/[^a-z0-9+_-]+/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3),
  );

  // Score sentences by query-term overlap while keeping original reading order
  const scored = sentences.map((s, idx) => {
    const lower = s.toLowerCase();
    let hits = 0;
    for (const term of qTerms) {
      if (lower.includes(term)) hits++;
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

function buildEvidenceGroundedFallback(
  question: string,
  papers: RetrievedPaper[],
  level: 'beginner' | 'intermediate' | 'advanced' = 'intermediate',
  retrievalError?: string,
): string {
  if (papers.length === 0) {
    return [
      '### Direct Summary',
      `No matching peer-reviewed publications were found for **"${question.slice(0, 120)}"**${retrievalError ? ` (${retrievalError})` : ''}.`,
      '',
      '### How to Get a Better Answer',
      '- Try including specific human gene symbols (e.g., `CD3D`, `MS4A1`, `TP53`), tissue names, or model names (`Geneformer`, `scGPT`, `ESM-2`, `AlphaFold`).',
      '',
      '### Limitations & Verification',
      'Nesteir never fabricates scientific claims or citations when no peer-reviewed evidence is retrieved.',
    ].join('\n');
  }

  const nonRetracted = papers.filter((p) => !p.retracted);
  if (nonRetracted.length === 0) {
    return [
      '### Direct Summary',
      'The only matching records retrieved for this query are marked as **retracted** and were excluded.',
      '',
      '### Limitations & Verification',
      'Please refine your query to retrieve non-retracted primary literature.',
    ].join('\n');
  }

  const top = nonRetracted[0];
  const topId = top.pmid ? `PMID:${top.pmid}` : `DOI:${top.doi}`;
  const leadSummary = extractCompleteSentences(top.abstractText, question, 2);

  const levelNote =
    level === 'beginner'
      ? 'Plain-language overview based on verified peer-reviewed sources:'
      : level === 'advanced'
        ? 'Technical evidence synthesis from retrieved primary & review literature:'
        : 'Structured summary grounded in verified peer-reviewed literature:';

  const takeaways = nonRetracted.slice(0, 3).map((p) => {
    const idTag = p.pmid ? `PMID:${p.pmid}` : `DOI:${p.doi}`;
    const typeLabel =
      p.publicationType === 'primary_research'
        ? 'Primary study'
        : p.publicationType === 'review'
          ? 'Review'
          : 'Preprint / Reference';
    const summary = extractCompleteSentences(p.abstractText, question, 1);
    return `- **${p.title}** (*${p.journal}, ${p.year ?? 'n.d.'}* • ${typeLabel} • ${idTag})\n  ${summary}`;
  });

  return [
    '### Direct Summary',
    levelNote,
    '',
    `${leadSummary} (${topId})`,
    '',
    '### Key Evidence',
    ...takeaways,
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
  },
): Promise<AskBiologyResult> {
  const question = (input.question || '').trim();
  if (!question) {
    return { ok: false, statusCode: 400, error: 'Question must be a non-empty string.' };
  }
  if (question.length > 4000) {
    return { ok: false, statusCode: 400, error: 'Question exceeds maximum length of 4,000 characters.' };
  }

  // 1. Validate conversation ownership BEFORE reading history or saving
  const conversation = await store.getConversationForUser(input.conversationId, input.userId);
  if (!conversation) {
    return { ok: false, statusCode: 404, error: 'Conversation not found or access denied.' };
  }

  // 2. Independent biological safety check (runs before LLM)
  const safety = checkBiologyPromptSafety(question);
  if (!safety.allowed) {
    return {
      ok: false,
      statusCode: 403,
      error: safety.reason,
      safeAlternative:
        'Safe educational alternative: You can ask about general human cell biology, immune cell marker genes, evolutionary ecology, or how public single-cell datasets are analyzed safely.',
    };
  }

  // 3. Retrieve reputable scientific literature (Hybrid Curated BM25 RAG + Live Europe PMC)
  const defaultHybridRetriever = async (q: string) => {
    const GENERIC_BIO_TERMS = new Set(['human', 'cell', 'gene', 'biology', 'model', 'network', 'single', 'single-cell']);
    const rankedCurated = retrieveBiologyPassages(q, undefined, 3);
    const strongCurated: RetrievedPaper[] = rankedCurated
      .filter((p) => {
        const specificMatches = p.matchedTerms.filter((t) => !GENERIC_BIO_TERMS.has(t));
        return specificMatches.length >= 1 && (p.matchedTerms.length >= 2 || specificMatches.length >= 1);
      })
      .map((p) => ({
        ...p.chunk,
        abstractText: p.chunk.text,
      }));

    const live = await searchEuropePMC(q, 4);

    // Put live Europe PMC papers FIRST unless a curated reference strongly matches specific query terms
    const hasExactCuratedHit = rankedCurated.some((p) => {
      const specificMatches = p.matchedTerms.filter((t) => !GENERIC_BIO_TERMS.has(t));
      return specificMatches.length >= 2 || p.matchedTerms.some((t) =>
        ['geneformer', 'scgpt', 'esm-2', 'alphafold', 'tabula', 'dnabert-2', 'pbmc', 'dna', 'pneumonia', 'vaccine'].includes(t),
      );
    });

    const primaryList = hasExactCuratedHit ? strongCurated : live.papers;
    const secondaryList = hasExactCuratedHit ? live.papers : strongCurated;

    const seen = new Set<string>();
    const merged: RetrievedPaper[] = [];
    for (const paper of [...primaryList, ...secondaryList]) {
      const k = (paper.pmid || paper.doi || paper.title || '').toLowerCase();
      if (k && !seen.has(k)) {
        seen.add(k);
        merged.push(paper);
      }
    }
    return { papers: merged.slice(0, 5), retrievalError: live.retrievalError };
  };
  const retriever = deps?.searchLiterature ?? defaultHybridRetriever;
  const { papers, retrievalError } = await retriever(question);
  const evidenceBlock = buildUntrustedEvidenceBlock(papers);

  // 4. Build prompt with strict separation: trusted system instructions vs. untrusted evidence & history
  const level = input.level ?? 'intermediate';
  const priorTurns = conversation.messages.slice(-8).map((m) => ({
    role: m.role,
    content: m.content,
  }));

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

  // 5. Call self-hosted Nesteir foundation model or deterministic evidence-grounded synthesis fallback
  const llm = deps?.completeLLM ?? defaultNesteirModelComplete;
  let answerText = '';
  let usedFallbackSynthesis = false;
  try {
    answerText = await llm(llmMessages);
    if (!answerText) throw new Error('EMPTY_LLM_RESPONSE');
  } catch {
    usedFallbackSynthesis = true;
    answerText = buildEvidenceGroundedFallback(question, papers, level, retrievalError);
  }

  // 6. Verify citations strictly against retrieved publications
  const verification = verifyCitations(answerText, papers);

  // 7. Save both turns to authenticated user's private conversation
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

  if (!userMessage || !assistantMessage) {
    return { ok: false, statusCode: 500, error: 'Failed to persist conversation messages.' };
  }

  if (conversation.title === 'New Chat' || conversation.title === 'New Biology Session') {
    await store.updateConversationTitleForUser(
      input.conversationId,
      input.userId,
      question.slice(0, 60),
    );
  }

  return {
    ok: true,
    statusCode: 200,
    userMessage,
    assistantMessage,
    verifiedCitations: verification.verifiedCitations,
    unverifiedCitationIds: verification.unverifiedIds,
    retrievedCount: papers.length,
    uncertaintyNote: verification.uncertaintyNote,
    usedFallbackSynthesis,
  };
}
