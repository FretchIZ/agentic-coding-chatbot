import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    { error: 'Server filesystem listing is disabled in Nesteir for security.' },
    { status: 403 },
  );
}
