import { NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/bioscholar-auth';
import { getBioScholarStore, MemoryBioScholarStore } from '@/lib/bioscholar-store';
import { runAuthenticatedBiologyQA } from '@/lib/bioscholar-workflow';
import { checkRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request) {
  const store = getBioScholarStore();
  const auth = await authenticateRequest(store, req);
  if (!auth) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const rl = checkRateLimit(`ask:${auth.user.id}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded. Please wait a moment.' }, { status: 429 });
  }

  try {
    const body = await req.json();
    const conversationId = typeof body?.conversationId === 'string' ? body.conversationId.trim() : '';
    const question = typeof body?.question === 'string' ? body.question : '';
    const level =
      body?.level === 'beginner' || body?.level === 'advanced' ? body.level : 'intermediate';

    if (!conversationId) {
      return NextResponse.json({ error: 'conversationId is required.' }, { status: 400 });
    }

    if (!process.env.DATABASE_URL && store instanceof MemoryBioScholarStore && conversationId.startsWith('conv_')) {
      store.hydrateStatelessConversation(conversationId, auth.user.id, question.slice(0, 60));
    }

    const result = await runAuthenticatedBiologyQA(store, {
      userId: auth.user.id,
      conversationId,
      question,
      level,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, safeAlternative: result.safeAlternative },
        { status: result.statusCode },
      );
    }

    return NextResponse.json(result, { status: 200 });
  } catch {
    return NextResponse.json({ error: 'Invalid request payload.' }, { status: 400 });
  }
}
