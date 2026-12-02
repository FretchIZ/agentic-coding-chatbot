import { NextResponse } from 'next/server';
import { checkBiologyPromptSafety } from '@/lib/biology-safety';
import { hybridRetrieveBiologyRAG } from '@/lib/biology-rag';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request) {
  const rl = checkRateLimit(`rag:${getClientIp(req)}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded. Try again shortly.' }, { status: 429 });
  }

  try {
    const body = await req.json();
    const query = String(body?.query || '').trim();
    const topK = Math.min(Math.max(Number(body?.topK || 4), 1), 6);
    const includeLive = body?.includeLiveEuropePMC !== false;

    if (!query || query.length > 1000) {
      return NextResponse.json({ error: 'Provide a biology query between 1 and 1,000 characters.' }, { status: 400 });
    }

    const safety = checkBiologyPromptSafety(query);
    if (!safety.allowed) {
      return NextResponse.json({ error: safety.reason }, { status: 403 });
    }

    const result = await hybridRetrieveBiologyRAG(query, {
      topK,
      includeLiveEuropePMC: includeLive,
    });
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'RAG query failed.' }, { status: 400 });
  }
}
