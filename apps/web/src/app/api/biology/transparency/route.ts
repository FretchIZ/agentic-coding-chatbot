import { NextResponse } from 'next/server';
import { HUMAN_PBMC_VOCAB } from '@/lib/biology-model';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    project: 'Nesteir — Human Single-Cell & Multi-Cell Biology Research Assistant',
    safety_layers: [
      '1. Role-based access control & strict task allowlist',
      '2. Metadata safety filter (Homo sapiens, normal tissue, de-identified only)',
      '3. Gene symbol & numeric range input validation',
      '4. Structured usage audit logging',
      '5. Human review queue for low-confidence (<60%) or high unknown-gene (>50%) outputs',
    ],
    allowed_uses: [
      'Cell-type classification on healthy human single-cell data',
      'Multi-cell healthy tissue composition analysis',
      'Gene expression pattern analysis & non-clinical biological research',
    ],
    forbidden_uses: [
      'Pathogen design or enhancement',
      'Toxin production or optimization',
      'Any biosecurity-sensitive task or clinical diagnosis',
    ],
    supported_marker_genes: Array.from(HUMAN_PBMC_VOCAB).sort(),
    pipelines: {
      track_a: '20-50M Pre-LN Transformer Encoder from scratch (free T4 GPU)',
      track_b: 'Up to 3B Pretrained Biology Model via 4-bit NF4 QLoRA (15 GB GPU)',
      multicell: 'Two-level Hierarchical MultiCellTissueTransformer with Attention Pooling',
    },
  });
}
