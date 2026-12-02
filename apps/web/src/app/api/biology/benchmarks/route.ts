import { NextResponse } from 'next/server';
import { runBiologyRAGBenchmark } from '@/lib/biology-benchmarks';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const report = runBiologyRAGBenchmark();
  return NextResponse.json(report, { headers: { 'Cache-Control': 'no-store' } });
}
