import path from 'path';
import { NextResponse } from 'next/server';
import { scanProject, listFiles } from '@/lib/codebase';
import { guardApiRoute } from '@/lib/api-guard';
import {
  isLocalExecutionEnabled,
  localExecutionDisabledResponse,
  resolveContainedPath,
  WorkspacePathError,
} from '@/lib/workspace';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const WORKSPACE = path.resolve(process.env.CODEBASE_PATH || process.cwd());

export async function GET(req: Request) {
  const guard = await guardApiRoute(req, { bucket: 'codebase-tree', limit: 60 });
  if ('response' in guard) return guard.response;

  if (!isLocalExecutionEnabled()) {
    return localExecutionDisabledResponse();
  }

  try {
    const { searchParams } = new URL(req.url);
    const subPath = searchParams.get('path');
    const targetDir = subPath ? resolveContainedPath(WORKSPACE, subPath) : WORKSPACE;

    const tree = scanProject(targetDir);
    const files = listFiles(targetDir).map((f) => path.relative(WORKSPACE, f));
    return NextResponse.json({
      root: path.basename(WORKSPACE),
      tree,
      fileCount: files.length,
      files: files.slice(0, 200),
    });
  } catch (err: any) {
    if (err instanceof WorkspacePathError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: err.message || 'Failed to scan workspace' }, { status: 500 });
  }
}
