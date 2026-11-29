import { NextResponse } from 'next/server';
import { getPrisma, type MessageRole } from '@codeagent/database';
import { guardApiRoute } from '@/lib/api-guard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function dbAvailable(): boolean {
  return !!process.env.DATABASE_URL;
}

function toMessageRole(role?: string): MessageRole {
  const normalized = (role || 'USER').toUpperCase();
  if (normalized === 'ASSISTANT' || normalized === 'AGENT' || normalized === 'SYSTEM') {
    return normalized;
  }
  return 'USER';
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardApiRoute(req, { bucket: 'conversations', limit: 120 });
  if ('response' in guard) return guard.response;

  const { id } = await params;
  const { role, content } = await req.json().catch(() => ({}));
  if (!dbAvailable()) return NextResponse.json({ ok: true });
  try {
    const p = getPrisma();
    const existing = await p.chat.findFirst({
      where: { id, userId: guard.user.id },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    await p.message.create({
      data: {
        chatId: existing.id,
        role: toMessageRole(role),
        content: typeof content === 'string' ? content : '',
      },
    });
    await p.chat.update({ where: { id: existing.id }, data: { updatedAt: new Date() } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}
