import { NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/bioscholar-auth';
import {
  getBioScholarStore,
  MemoryBioScholarStore,
  type BioScholarStore,
} from '@/lib/bioscholar-store';
import { runAuthenticatedBiologyQA } from '@/lib/bioscholar-workflow';
import { checkRateLimit } from '@/lib/rate-limit';
import { recordQueryUsage } from '@/lib/usage-monitor';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function seedPriorHistoryIfEmpty(
  store: BioScholarStore,
  conversationId: string,
  userId: string,
  rawHistory: unknown,
): Promise<void> {
  if (!Array.isArray(rawHistory) || rawHistory.length === 0) return;
  const existing = await store.getConversationForUser(conversationId, userId);
  if (!existing || existing.messages.length > 0) return;

  for (const item of rawHistory.slice(-6)) {
    if (!item || typeof item !== 'object') continue;
    const role =
      (item as any).role === 'assistant'
        ? 'assistant'
        : (item as any).role === 'user'
          ? 'user'
          : null;
    const content =
      typeof (item as any).content === 'string'
        ? (item as any).content.trim().slice(0, 3000)
        : '';
    if (role && content) {
      await store.appendMessageForUser(conversationId, userId, { role, content });
    }
  }
}

export async function POST(req: Request) {
  const startedAt = Date.now();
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
      {
        error: `Rate limit exceeded. Please wait ${retryAfter}s and try again.`,
        retryAfterSeconds: retryAfter,
      },
      { status: 429, headers: { 'Retry-After': String(retryAfter) } },
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request payload.' }, { status: 400 });
  }

  const conversationId =
    typeof body?.conversationId === 'string' ? body.conversationId.trim() : '';
  const question = typeof body?.question === 'string' ? body.question : '';
  const level =
    body?.level === 'beginner' || body?.level === 'advanced' ? body.level : 'intermediate';

  if (auth && !conversationId) {
    return NextResponse.json({ error: 'conversationId is required.' }, { status: 400 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
        );
      };

      try {
        let activeStore: BioScholarStore = store;
        let activeUserId = auth?.user.id || 'guest';
        let activeConvId = conversationId;

        if (!auth) {
          const guestStore = new MemoryBioScholarStore();
          const guestConv = await guestStore.createConversation(
            'guest',
            question.slice(0, 60) || 'Guest Session',
          );
          await seedPriorHistoryIfEmpty(guestStore, guestConv.id, 'guest', body?.history);
          activeStore = guestStore;
          activeUserId = 'guest';
          activeConvId = guestConv.id;
        } else if (conversationId.startsWith('conv_local_')) {
          const localFallbackStore = new MemoryBioScholarStore();
          localFallbackStore.hydrateStatelessConversation(
            conversationId,
            auth.user.id,
            question.slice(0, 60) || 'Research Session',
          );
          await seedPriorHistoryIfEmpty(localFallbackStore, conversationId, auth.user.id, body?.history);
          activeStore = localFallbackStore;
        } else if (
          !process.env.DATABASE_URL &&
          store instanceof MemoryBioScholarStore &&
          conversationId.startsWith('conv_')
        ) {
          store.hydrateStatelessConversation(conversationId, auth.user.id, question.slice(0, 60));
          await seedPriorHistoryIfEmpty(store, conversationId, auth.user.id, body?.history);
        }

        const result = await runAuthenticatedBiologyQA(
          activeStore,
          {
            userId: activeUserId,
            conversationId: activeConvId,
            question,
            level,
          },
          {
            onTrace: (trace) => sendEvent('trace', { agentTrace: trace }),
            onToken: (delta) => sendEvent('token', { token: delta }),
          },
        );

        const latencyMs = Date.now() - startedAt;

        if (!result.ok) {
          recordQueryUsage({
            endpoint: 'stream',
            question,
            latencyMs,
            statusCode: result.statusCode,
            outcome: result.statusCode === 403 ? 'safety_refusal' : 'error',
            agentStepsExecuted: result.agentTrace?.length ?? 0,
            isGuest: !auth,
          });
          if (result.statusCode === 403) {
            sendEvent('refusal', {
              statusCode: result.statusCode,
              error: result.error,
              safeAlternative: result.safeAlternative,
              agentTrace: result.agentTrace,
            });
          } else {
            sendEvent('error', {
              statusCode: result.statusCode,
              error: result.error,
            });
          }
        } else {
          const modelStreamed =
            Boolean(process.env.NESTEIR_MODEL_URL) && !result.usedFallbackSynthesis;
          recordQueryUsage({
            endpoint: 'stream',
            question,
            latencyMs,
            statusCode: 200,
            outcome: result.trustLevel || 'verified',
            citationsCount: result.verifiedCitations?.length ?? 0,
            agentStepsExecuted: result.agentTrace?.length ?? 0,
            modelStreamed,
            usedFallbackSynthesis: Boolean(result.usedFallbackSynthesis),
            isGuest: !auth,
          });
          sendEvent('done', {
            ...result,
            isGuest: !auth,
            modelStreamed,
          });
        }
      } catch (err) {
        recordQueryUsage({
          endpoint: 'stream',
          question,
          latencyMs: Date.now() - startedAt,
          statusCode: 500,
          outcome: 'error',
          isGuest: !auth,
        });
        console.error('[api/bioscholar/stream] Stream error:', err);
        sendEvent('error', {
          error: 'An unexpected error occurred while streaming your biology answer.',
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
