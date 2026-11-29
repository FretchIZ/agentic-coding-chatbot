import { NextResponse } from 'next/server';
import { getPrisma } from '@codeagent/database';
import { guardApiRoute } from '@/lib/api-guard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function dbAvailable(): boolean {
  return !!process.env.DATABASE_URL;
}

export async function GET(req: Request) {
  const guard = await guardApiRoute(req, { bucket: 'conversations', limit: 120 });
  if ('response' in guard) return guard.response;

  if (!dbAvailable()) return NextResponse.json([]);
  try {
    const p = getPrisma();
    const chats = await p.chat.findMany({
      where: { userId: guard.user.id },
      orderBy: { updatedAt: 'desc' },
    });
    return NextResponse.json(
      chats.map((c: { id: string; title: string; createdAt: Date; updatedAt: Date }) => ({
        id: c.id,
        title: c.title,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        messages: [],
      })),
    );
  } catch {
    return NextResponse.json({ error: 'Failed to load conversations' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const guard = await guardApiRoute(req, { bucket: 'conversations', limit: 120 });
  if ('response' in guard) return guard.response;

  const { title } = await req.json().catch(() => ({}));

  if (!dbAvailable()) {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const now = new Date().toISOString();
    return NextResponse.json({ id, title: title || 'New Chat', messages: [], createdAt: now, updatedAt: now });
  }

  try {
    const p = getPrisma();
    const chat = await p.chat.create({
      data: {
        title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 200) : 'New Chat',
        userId: guard.user.id,
      },
    });
    return NextResponse.json({
      id: chat.id,
      title: chat.title,
      messages: [],
      createdAt: chat.createdAt.toISOString(),
      updatedAt: chat.updatedAt.toISOString(),
    });
  } catch {
    return NextResponse.json({ error: 'Failed to create' }, { status: 500 });
  }
}
