import { NextResponse } from 'next/server';
import { execSync } from 'child_process';
import { writeFileSync, readFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { tmpdir } from 'os';
import { guardApiRoute } from '@/lib/api-guard';
import {
  isLocalExecutionEnabled,
  localExecutionDisabledResponse,
  resolveContainedPath,
  WorkspacePathError,
} from '@/lib/workspace';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const WORKSPACE = join(tmpdir(), 'sai-workspace');
const TIMEOUT = 30000;
const MAX_OUTPUT = 10000;

const BLOCKED_PATTERNS = [
  /rm\s+-rf\s+\//, /format\s+[c-z]:/, /mkfs/, /dd\s+if=/, /:\(\)\s*\{/, />\s*\/dev\//,
];

function blocked(cmd: string): boolean {
  return BLOCKED_PATTERNS.some((p) => p.test(cmd));
}

function ensureDir() {
  try {
    mkdirSync(WORKSPACE, { recursive: true });
  } catch {}
}

export async function POST(req: Request) {
  const guard = await guardApiRoute(req, { bucket: 'execute', limit: 30 });
  if ('response' in guard) return guard.response;

  if (!isLocalExecutionEnabled()) {
    return localExecutionDisabledResponse();
  }

  try {
    const { command } = await req.json();
    if (!command || typeof command !== 'string') {
      return NextResponse.json({ error: 'No command' }, { status: 400 });
    }

    if (blocked(command)) {
      return NextResponse.json({ output: '', error: 'Command blocked for safety' }, { status: 403 });
    }

    ensureDir();

    const start = Date.now();
    let stdout = '';
    let stderr = '';

    try {
      const result = execSync(command, {
        cwd: WORKSPACE,
        timeout: TIMEOUT,
        encoding: 'utf-8',
        maxBuffer: 1024 * 1024,
        windowsHide: true,
      });
      stdout = (result || '').slice(0, MAX_OUTPUT);
    } catch (e: any) {
      stdout = (e.stdout || '').slice(0, MAX_OUTPUT);
      stderr = (e.stderr || e.message || '').slice(0, MAX_OUTPUT);
    }

    const elapsed = Date.now() - start;

    return NextResponse.json({
      stdout,
      stderr,
      exitCode: stderr ? 1 : 0,
      elapsed,
      cwd: WORKSPACE,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Execution failed' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const guard = await guardApiRoute(req, { bucket: 'execute', limit: 30 });
  if ('response' in guard) return guard.response;

  if (!isLocalExecutionEnabled()) {
    return localExecutionDisabledResponse();
  }

  try {
    const { path: targetPath, content } = await req.json();
    if (!targetPath || typeof targetPath !== 'string') {
      return NextResponse.json({ error: 'No path' }, { status: 400 });
    }
    ensureDir();
    const fullPath = resolveContainedPath(WORKSPACE, targetPath);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, typeof content === 'string' ? content : '', 'utf-8');
    return NextResponse.json({ ok: true, path: targetPath });
  } catch (err: any) {
    if (err instanceof WorkspacePathError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: err.message || 'Failed to write file' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const guard = await guardApiRoute(req, { bucket: 'execute', limit: 30 });
  if ('response' in guard) return guard.response;

  if (!isLocalExecutionEnabled()) {
    return localExecutionDisabledResponse();
  }

  const { searchParams } = new URL(req.url);
  const targetPath = searchParams.get('path');
  if (!targetPath) return NextResponse.json({ error: 'No path' }, { status: 400 });

  try {
    ensureDir();
    const fullPath = resolveContainedPath(WORKSPACE, targetPath);
    const content = readFileSync(fullPath, 'utf-8');
    return NextResponse.json({ content });
  } catch (err: any) {
    if (err instanceof WorkspacePathError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'File not found' }, { status: 404 });
  }
}
