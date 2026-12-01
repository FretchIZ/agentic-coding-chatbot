import { NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/bioscholar-auth';
import { getBioScholarStore } from '@/lib/bioscholar-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const store = getBioScholarStore();
  const auth = await authenticateRequest(store, req);
  if (!auth) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const { id } = await params;
  const conversation = await store.getConversationForUser(id, auth.user.id);
  if (!conversation) {
    return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
  }
  return NextResponse.json(conversation);
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const store = getBioScholarStore();
  const auth = await authenticateRequest(store, req);
  if (!auth) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const { id } = await params;
  try {
    const body = await req.json();
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 120) : '';
    if (!title) {
      return NextResponse.json({ error: 'Valid title is required.' }, { status: 400 });
    }
    const updated = await store.updateConversationTitleForUser(id, auth.user.id, title);
    if (!updated) {
      return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const store = getBioScholarStore();
  const auth = await authenticateRequest(store, req);
  if (!auth) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const { id } = await params;
  const deleted = await store.deleteConversationForUser(id, auth.user.id);
  if (!deleted) {
    return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
