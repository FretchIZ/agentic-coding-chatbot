import { NextResponse } from 'next/server';
import { searchWeb } from '@/lib/search';
import { guardApiRoute } from '@/lib/api-guard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request) {
  const guard = await guardApiRoute(req, { bucket: 'web-search', limit: 30 });
  if ('response' in guard) return guard.response;

  const { searchParams } = new URL(req.url);
  const query = searchParams.get('q')?.trim();
  if (!query) return NextResponse.json({ error: 'Missing query' }, { status: 400 });

  const results = await searchWeb(query);
  return NextResponse.json({ results: results || 'No search results found.', source: 'DuckDuckGo' });
}
