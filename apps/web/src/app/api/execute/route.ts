import { NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/bioscholar-auth';
import { getBioScholarStore } from '@/lib/bioscholar-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function rejectUnlessAdminSandbox(req: Request): Promise<NextResponse> {
  if (process.env.ENABLE_SANDBOX_EXEC !== 'true') {
    return NextResponse.json(
      { error: 'Command and workspace file execution is disabled in BioScholar AI for security.' },
      { status: 403 },
    );
  }
  const auth = await authenticateRequest(getBioScholarStore(), req);
  if (!auth || auth.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 403 });
  }
  return NextResponse.json(
    { error: 'Isolated sandbox runner is not configured in this environment.' },
    { status: 501 },
  );
}

export async function POST(req: Request) {
  return rejectUnlessAdminSandbox(req);
}

export async function PUT(req: Request) {
  return rejectUnlessAdminSandbox(req);
}

export async function GET(req: Request) {
  return rejectUnlessAdminSandbox(req);
}
