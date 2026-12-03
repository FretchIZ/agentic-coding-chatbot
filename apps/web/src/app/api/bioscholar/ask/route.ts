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

  const clientIp =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'unknown';
  const rlKey = auth ? `ask:${auth.user.id}` : `ask:guest:${clientIp}`;
  const rl = checkRateLimit(rlKey, 20, 60_000);
  if (!rl.allowed) {
    const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { error: `Rate limit exceeded. Please wait ${retryAfter}s and try again.`, retryAfterSeconds: retryAfter },
      { status: 429, headers: { 'Retry-After': String(retryAfter) } },
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request payload.' }, { status: 400 });
  }

  try {
    const conversationId = typeof body?.conversationId === 'string' ? body.conversationId.trim() : '';
    const question = typeof body?.question === 'string' ? body.question : '';
    const level =
      body?.level === 'beginner' || body?.level === 'advanced' ? body.level : 'intermediate';

    // Guest mode: run the exact same 4-agent safety + Hybrid RAG + citation verification
    // inside an ephemeral isolated store without touching any user's private conversations.
    if (!auth) {
      const guestStore = new MemoryBioScholarStore();
      const guestConv = await guestStore.createConversation('guest', question.slice(0, 60) || 'Guest Session');
      const result = await runAuthenticatedBiologyQA(guestStore, {
        userId: 'guest',
        conversationId: guestConv.id,
        question,
        level,
      });

      if (!result.ok) {
        return NextResponse.json(
          { error: result.error, safeAlternative: result.safeAlternative, agentTrace: result.agentTrace },
          { status: result.statusCode },
        );
      }

      return NextResponse.json({ ...result, isGuest: true }, { status: 200 });
    }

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
        { error: result.error, safeAlternative: result.safeAlternative, agentTrace: result.agentTrace },
        { status: result.statusCode },
      );
    }

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    console.error('[api/bioscholar/ask] Unexpected error:', err);
    return NextResponse.json(
      { error: 'An unexpected server error occurred while verifying your biology query.' },
      { status: 500 },
    );
  }
}
