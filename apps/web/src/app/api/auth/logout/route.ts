import { NextResponse } from 'next/server';
import { buildClearSessionCookie, extractRawTokenFromRequest, logoutToken } from '@/lib/bioscholar-auth';
import { getBioScholarStore } from '@/lib/bioscholar-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request) {
  const token = extractRawTokenFromRequest(req);
  await logoutToken(getBioScholarStore(), token);
  const res = NextResponse.json({ ok: true });
  res.headers.set('Set-Cookie', buildClearSessionCookie());
  return res;
}
