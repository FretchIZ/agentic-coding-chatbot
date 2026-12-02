import { NextResponse } from 'next/server';
import { lookupHumanProtein } from '@/lib/protein-lookup';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`protein:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded. Try again shortly.' }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const query = searchParams.get('query') || '';
  const { record, error } = await lookupHumanProtein(query);
  if (!record) {
    return NextResponse.json({ error: error || 'Protein not found.' }, { status: 404 });
  }
  return NextResponse.json({ record });
}
