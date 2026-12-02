import { NextResponse } from 'next/server';
import { inspectBiologicalDataset } from '@/lib/dataset-explorer';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`dataset:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded. Try again shortly.' }, { status: 429 });
  }

  try {
    const body = await req.json();
    const format = String(body?.format || '').toLowerCase();
    const content = String(body?.content || '');
    if (format !== 'fasta' && format !== 'csv' && format !== 'tsv') {
      return NextResponse.json({ error: "format must be 'fasta', 'csv', or 'tsv'." }, { status: 400 });
    }
    const report = inspectBiologicalDataset(content, format);
    return NextResponse.json({ report });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Dataset inspection failed.' }, { status: 400 });
  }
}
