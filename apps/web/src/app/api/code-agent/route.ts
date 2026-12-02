import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST() {
  return NextResponse.json(
    {
      error:
        'Legacy coding-agent endpoint is disabled. Use authenticated Nesteir biology endpoints (/api/bioscholar/ask or /api/biology/predict).',
    },
    { status: 403 },
  );
}
