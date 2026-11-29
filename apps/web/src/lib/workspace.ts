import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';

export class WorkspacePathError extends Error {
  status: number;

  constructor(message: string, status = 403) {
    super(message);
    this.name = 'WorkspacePathError';
    this.status = status;
  }
}

export function isRunningOnVercel(): boolean {
  return process.env.VERCEL === '1' || process.env.VERCEL === 'true' || Boolean(process.env.VERCEL_ENV);
}

/**
 * Local shell/filesystem execution is strictly opt-in via ENABLE_LOCAL_EXECUTION=true
 * and is unconditionally disabled on Vercel.
 */
export function isLocalExecutionEnabled(): boolean {
  if (isRunningOnVercel()) return false;
  return process.env.ENABLE_LOCAL_EXECUTION === 'true';
}

export function localExecutionDisabledResponse(): NextResponse {
  return NextResponse.json(
    { error: 'Local execution is disabled in this environment.' },
    { status: 403 },
  );
}

function isWithinRoot(canonicalRoot: string, candidatePath: string): boolean {
  const rel = path.relative(canonicalRoot, candidatePath);
  if (!rel) return true;
  if (rel === '..' || rel.startsWith(`..${path.sep}`)) return false;
  if (path.isAbsolute(rel)) return false;
  return true;
}

function getCanonicalRoot(workspaceRoot: string): string {
  const resolvedRoot = path.resolve(workspaceRoot);
  if (fs.existsSync(resolvedRoot)) {
    return fs.realpathSync(resolvedRoot);
  }
  return resolvedRoot;
}

/**
 * Resolves a user- or model-supplied path strictly within workspaceRoot.
 * Rejects path traversal (..), absolute escapes, null bytes, and symlink escapes.
 */
export function resolveContainedPath(workspaceRoot: string, targetPath: string): string {
  if (typeof targetPath !== 'string' || !targetPath.trim()) {
    throw new WorkspacePathError('Invalid path.', 400);
  }
  if (targetPath.includes('\0')) {
    throw new WorkspacePathError('Invalid path.', 400);
  }

  const canonicalRoot = getCanonicalRoot(workspaceRoot);
  const resolved = path.resolve(canonicalRoot, targetPath);

  if (!isWithinRoot(canonicalRoot, resolved)) {
    throw new WorkspacePathError('Access denied: path escapes workspace root.', 403);
  }

  if (fs.existsSync(resolved)) {
    const realTarget = fs.realpathSync(resolved);
    if (!isWithinRoot(canonicalRoot, realTarget)) {
      throw new WorkspacePathError('Access denied: symlink escapes workspace root.', 403);
    }
    return realTarget;
  }

  // For paths that do not exist yet (e.g. write_file), verify the nearest existing ancestor.
  let ancestor = path.dirname(resolved);
  while (ancestor && !fs.existsSync(ancestor)) {
    const parent = path.dirname(ancestor);
    if (parent === ancestor) break;
    ancestor = parent;
  }

  if (ancestor && fs.existsSync(ancestor)) {
    const realAncestor = fs.realpathSync(ancestor);
    if (!isWithinRoot(canonicalRoot, realAncestor)) {
      throw new WorkspacePathError('Access denied: target directory escapes workspace root.', 403);
    }
  }

  return resolved;
}
