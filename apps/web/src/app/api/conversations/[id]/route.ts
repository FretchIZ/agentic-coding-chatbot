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

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardApiRoute(req, { bucket: 'conversations', limit: 120 });
  if ('response' in guard) return guard.response;

  const { id } = await params;
  if (!dbAvailable()) return NextResponse.json(null, { status: 404 });
  try {
    const p = getPrisma();
    const chat = await p.chat.findFirst({
      where: { id, userId: guard.user.id },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!chat) return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    return NextResponse.json({
      id: chat.id,
      title: chat.title,
      messages: chat.messages.map((m: { role: string; content: string }) => ({
        role: m.role.toLowerCase(),
        content: m.content,
      })),
      createdAt: chat.createdAt.toISOString(),
      updatedAt: chat.updatedAt.toISOString(),
    });
  } catch {
    return NextResponse.json({ error: 'Failed to load conversation' }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardApiRoute(req, { bucket: 'conversations', limit: 120 });
  if ('response' in guard) return guard.response;

  const { id } = await params;
  if (!dbAvailable()) return NextResponse.json({ ok: true });
  try {
    const p = getPrisma();
    const result = await p.chat.deleteMany({ where: { id, userId: guard.user.id } });
    if (result.count === 0) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Failed to delete' }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardApiRoute(req, { bucket: 'conversations', limit: 120 });
  if ('response' in guard) return guard.response;

  const { id } = await params;
  const { title, messages } = await req.json().catch(() => ({}));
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

    const data: { title?: string } = {};
    if (typeof title === 'string' && title.trim()) data.title = title.trim().slice(0, 200);
    if (Array.isArray(messages)) {
      await p.message.deleteMany({ where: { chatId: existing.id } });
      if (messages.length > 0) {
        await p.message.createMany({
          data: messages.map((m: { role?: string; content?: string }) => ({
            chatId: existing.id,
            role: toMessageRole(m.role),
            content: typeof m.content === 'string' ? m.content : '',
          })),
        });
      }
    }
    if (Object.keys(data).length > 0) {
      await p.chat.update({ where: { id: existing.id }, data });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Failed to update' }, { status: 500 });
  }
}
