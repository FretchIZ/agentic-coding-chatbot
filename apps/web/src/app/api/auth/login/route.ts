import { NextResponse } from 'next/server';
import { buildSessionCookie, loginUser } from '@/lib/bioscholar-auth';
import { getBioScholarStore } from '@/lib/bioscholar-store';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request) {
  const rl = checkRateLimit(`login:${getClientIp(req)}`, 10, 15 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many login attempts. Please wait and retry.' }, { status: 429 });
  }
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
