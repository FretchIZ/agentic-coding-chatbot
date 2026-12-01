import { NextResponse } from 'next/server';
import {
  runSafeMultiCellInference,
  runSafeSingleCellInference,
} from '@/lib/biology-model';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const body = await req.json();

    // Multi-cell tissue batch mode
    if (Array.isArray(body.cells)) {
      const result = runSafeMultiCellInference({
        user_id: String(body.user_id || ''),
        role: String(body.role || ''),
        task: String(body.task || 'cell_type_classification'),
        organism: String(body.organism || ''),
        disease: String(body.disease || ''),
        deidentified: Boolean(body.deidentified),
        tissue: String(body.tissue || 'peripheral blood'),
        cells: body.cells,
        notes: String(body.notes || ''),
      });
      return NextResponse.json(result, { status: result.status === 'rejected' ? 403 : 200 });
    }

    // Single-cell mode
    const result = runSafeSingleCellInference({
      user_id: String(body.user_id || ''),
      role: String(body.role || ''),
      task: String(body.task || 'cell_type_classification'),
      organism: String(body.organism || ''),
      disease: String(body.disease || ''),
      deidentified: Boolean(body.deidentified),
      gene_expression: body.gene_expression,
      notes: String(body.notes || ''),
    });
    return NextResponse.json(result, { status: result.status === 'rejected' ? 403 : 200 });
  } catch (err: any) {
    return NextResponse.json({ error: `Invalid request payload: ${err.message}` }, { status: 400 });
  }
}
