import { NextResponse } from 'next/server';
import { buildSessionCookie, registerUser } from '@/lib/bioscholar-auth';
import { getBioScholarStore } from '@/lib/bioscholar-store';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request) {
  const rl = checkRateLimit(`register:${getClientIp(req)}`, 10, 15 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many registration attempts. Please wait and retry.' }, { status: 429 });
  }
  try {
    const body = await req.json();
    const { user, rawToken, expiresAt } = await registerUser(getBioScholarStore(), {
      email: String(body?.email || ''),
      password: String(body?.password || ''),
      name: body?.name ? String(body.name) : null,
    });

    const res = NextResponse.json({ user }, { status: 201 });
    res.headers.set('Set-Cookie', buildSessionCookie(rawToken, expiresAt));
    return res;
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (msg.startsWith('INVALID_INPUT:')) {
      return NextResponse.json({ error: msg.slice('INVALID_INPUT:'.length) }, { status: 400 });
    }
    if (msg === 'EMAIL_EXISTS') {
      return NextResponse.json({ error: 'An account with this email already exists.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Registration failed.' }, { status: 500 });
  }
}
