import { NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/bioscholar-auth';
import { getBioScholarStore } from '@/lib/bioscholar-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request) {
  const store = getBioScholarStore();
  const auth = await authenticateRequest(store, req);
  if (!auth) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const conversations = await store.listConversationsForUser(auth.user.id);
  return NextResponse.json(conversations);
}

export async function POST(req: Request) {
  const store = getBioScholarStore();
  const auth = await authenticateRequest(store, req);
  if (!auth) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  try {
    const body = await req.json().catch(() => ({}));
    const title = typeof body?.title === 'string' ? body.title.slice(0, 120) : 'New Biology Session';
    const created = await store.createConversation(auth.user.id, title);
    return NextResponse.json(created, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Failed to create conversation.' }, { status: 500 });
  }
}
