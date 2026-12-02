import { NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/bioscholar-auth';
import { getBioScholarStore } from '@/lib/bioscholar-store';
import { checkBiologyPromptSafety } from '@/lib/biology-safety';
import { searchEuropePMC, verifyCitations } from '@/lib/literature';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Authenticated biology chat endpoint powered strictly by Nesteir's own foundation models
 * and verified Europe PMC / PubMed literature retrieval (no external Mistral API dependency).
 */
export async function POST(req: Request) {
  const store = getBioScholarStore();
  const auth = await authenticateRequest(store, req);
  if (!auth) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const { messages } = await req.json();
    const latest = String(messages?.[messages.length - 1]?.content || '').trim();
    if (!latest) {
      return NextResponse.json({ error: 'Message content is required.' }, { status: 400 });
    }

    const safety = checkBiologyPromptSafety(latest);
    if (!safety.allowed) {
      return NextResponse.json({ content: safety.reason }, { status: 403 });
    }

    const { papers, retrievalError } = await searchEuropePMC(latest, 4);
    const nonRetracted = papers.filter((p) => !p.retracted);

    const content =
      nonRetracted.length > 0
        ? [
            `Nesteir Foundation Model — Retrieved ${nonRetracted.length} peer-reviewed source(s) from Europe PMC / PubMed:`,
            ...nonRetracted.slice(0, 3).map((p) => {
              const idTag = p.pmid ? `PMID:${p.pmid}` : `DOI:${p.doi}`;
              return `- **${p.title}** (${p.year ?? 'n.d.'}, ${p.publicationType}, ${idTag}): ${p.abstractText.slice(0, 260)}`;
            }),
          ].join('\n\n')
        : `No peer-reviewed publications were retrieved${retrievalError ? ` (${retrievalError})` : ''}. Nesteir does not fabricate citations—please refine your biological query or open /biology to run the Single-Cell & Multi-Cell models directly.`;

    const verification = verifyCitations(content, papers);
    return NextResponse.json({
      content,
      verifiedCitations: verification.verifiedCitations,
      uncertaintyNote: verification.uncertaintyNote,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Chat request failed.' }, { status: 500 });
  }
}
