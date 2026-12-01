import { NextResponse } from 'next/server';
import { buildSessionCookie, loginUser } from '@/lib/bioscholar-auth';
import { getBioScholarStore } from '@/lib/bioscholar-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const result = await loginUser(getBioScholarStore(), {
      email: String(body?.email || ''),
      password: String(body?.password || ''),
    });

    if (!result) {
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    const res = NextResponse.json({ user: result.user }, { status: 200 });
    res.headers.set('Set-Cookie', buildSessionCookie(result.rawToken, result.expiresAt));
    return res;
  } catch {
    return NextResponse.json({ error: 'Login failed.' }, { status: 400 });
  }
}
