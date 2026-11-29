import type { NextResponse } from 'next/server';
import { requireAuth, type AuthenticatedUser } from './server-auth';
import { checkRateLimit, rateLimitResponse, type RateLimitResult } from './rate-limit';

export interface GuardOptions {
  bucket: string;
  limit: number;
  windowMs?: number;
}

export type GuardResult =
  | { user: AuthenticatedUser; token: string; rateLimit: RateLimitResult }
  | { response: NextResponse };

export async function guardApiRoute(req: Request, options: GuardOptions): Promise<GuardResult> {
  const auth = await requireAuth(req);
  if ('response' in auth) return auth;

  const rl = await checkRateLimit(auth.user.id, options.bucket, options.limit, options.windowMs);
  if (!rl.allowed) {
    return { response: rateLimitResponse(rl) };
  }

  return { user: auth.user, token: auth.token, rateLimit: rl };
}
