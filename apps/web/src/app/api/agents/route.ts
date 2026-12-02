import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    { error: 'Legacy agents endpoint disabled. Use /api/biology/models.' },
    { status: 403 },
  );
}

export async function POST() {
  return NextResponse.json(
    { error: 'Legacy agents endpoint disabled. Use /api/bioscholar/ask or /api/biology/predict.' },
    { status: 403 },
  );
}
