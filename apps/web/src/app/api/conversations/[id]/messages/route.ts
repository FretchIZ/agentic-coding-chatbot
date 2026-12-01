import { NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/bioscholar-auth';
import { getBioScholarStore } from '@/lib/bioscholar-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const store = getBioScholarStore();
  const auth = await authenticateRequest(store, req);
  if (!auth) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const { id } = await params;
  try {
    const body = await req.json();
    const role = body?.role === 'assistant' ? 'assistant' : body?.role === 'user' ? 'user' : null;
    const content = typeof body?.content === 'string' ? body.content.trim() : '';
    if (!role || !content || content.length > 16000) {
      return NextResponse.json({ error: 'Valid role and non-empty content required.' }, { status: 400 });
    }
    const saved = await store.appendMessageForUser(id, auth.user.id, { role, content });
    if (!saved) {
      return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
    }
    return NextResponse.json(saved, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
}
