import { NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/rate-limit';
import {
  getUsageMonitorSnapshot,
  isValidInteractionAction,
  recordInteractionUsage,
} from '@/lib/usage-monitor';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const snapshot = getUsageMonitorSnapshot();
  return NextResponse.json(snapshot, {
    status: 200,
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  });
}

export async function POST(req: Request) {
  const clientIp =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'unknown';
  const rl = checkRateLimit(`telemetry:${clientIp}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Telemetry rate limit exceeded.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const action = (body as Record<string, unknown>)?.action;
  if (!isValidInteractionAction(action)) {
    return NextResponse.json(
      { error: 'Invalid telemetry action. Expected like, dislike, copy, regenerate, download, or share.' },
      { status: 400 },
    );
  }

  const conversationId =
    typeof (body as Record<string, unknown>)?.conversationId === 'string'
      ? ((body as Record<string, unknown>).conversationId as string)
      : undefined;

  const event = recordInteractionUsage(action, conversationId);
  return NextResponse.json({ ok: true, event }, { status: 200 });
}
