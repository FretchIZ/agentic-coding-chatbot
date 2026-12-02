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

function buildEvidenceGroundedFallback(question: string, papers: RetrievedPaper[], retrievalError?: string): string {
  if (papers.length === 0) {
    return [
      `I could not retrieve peer-reviewed publications for "${question.slice(0, 120)}"${retrievalError ? ` (${retrievalError})` : ''}.`,
      'Uncertainty: Without retrieved primary literature or an active server-side language model key, I will not fabricate scientific claims or citations. Please retry when literature retrieval is reachable or refine your biological keywords.',
    ].join('\n\n');
  }

  const nonRetracted = papers.filter((p) => !p.retracted);
  const bullets = nonRetracted.slice(0, 3).map((p) => {
    const idTag = p.pmid ? `PMID:${p.pmid}` : `DOI:${p.doi}`;
    const snippet = p.abstractText ? p.abstractText.slice(0, 260) : 'Abstract not provided by index.';
    return `- **${p.title}** (${p.year ?? 'n.d.'}, ${p.publicationType}, ${idTag}): ${snippet}`;
  });

  return [
    `Retrieved ${nonRetracted.length} relevant publication(s) from Europe PMC / PubMed for your biology question:`,
    ...bullets,
    'Uncertainty: This summary reflects retrieved abstracts only (no generative model key was invoked). Review the linked primary articles for full experimental context and limitations.',
  ].join('\n\n');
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
    const curatedPapers: RetrievedPaper[] = retrieveBiologyPassages(q, undefined, 3).map((p) => ({
      ...p.chunk,
      abstractText: p.chunk.text,
    }));
    const live = await searchEuropePMC(q, 3);
    const seen = new Set(curatedPapers.map((p) => (p.pmid || p.doi || '').toLowerCase()));
    const merged = [...curatedPapers];
    for (const lp of live.papers) {
      const k = (lp.pmid || lp.doi || '').toLowerCase();
      if (k && !seen.has(k)) {
        seen.add(k);
        merged.push(lp);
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
    answerText = buildEvidenceGroundedFallback(question, papers, retrievalError);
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
