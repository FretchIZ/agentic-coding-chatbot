import { NextResponse } from 'next/server';
import { listModelsByModality, type BioFoundationModelSpec } from '@/lib/model-registry';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const modality = searchParams.get('modality') as BioFoundationModelSpec['modality'] | null;
  const models = listModelsByModality(modality || undefined);
  return NextResponse.json({ models, count: models.length });
}
