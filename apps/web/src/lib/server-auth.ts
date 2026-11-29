import { createHash } from 'crypto';
import { NextResponse } from 'next/server';

export interface AuthenticatedUser {
  id: string;
  email: string;
}

type CacheEntry = {
  user: AuthenticatedUser;
  expiresAt: number;
};

const CACHE_TTL_MS = 30_000;
const MAX_CACHE_SIZE = 500;

const globalForAuthCache = globalThis as unknown as {
  __saiAuthCache?: Map<string, CacheEntry>;
};

function getAuthCache(): Map<string, CacheEntry> {
  if (!globalForAuthCache.__saiAuthCache) {
    globalForAuthCache.__saiAuthCache = new Map();
  }
  return globalForAuthCache.__saiAuthCache;
}

function getSupabaseConfig(): { url: string; anonKey: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function isSupabaseAuthConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

function extractJwtExpMs(token: string): number | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (typeof payload.exp === 'number') {
      return payload.exp * 1000;
    }
  } catch {
    return null;
  }
  return null;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function verifySupabaseToken(token: string): Promise<AuthenticatedUser | null> {
  const config = getSupabaseConfig();
  if (!config) {
    throw new Error('AUTH_NOT_CONFIGURED');
  }

  const now = Date.now();
  const jwtExpMs = extractJwtExpMs(token);
  if (jwtExpMs !== null && jwtExpMs <= now) {
    return null;
  }

  const cache = getAuthCache();
  const key = hashToken(token);
  const cached = cache.get(key);
  if (cached) {
    if (cached.expiresAt > now) {
      return cached.user;
    }
    cache.delete(key);
  }

  const res = await fetch(`${config.url}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    return null;
  }

  const data = await res.json().catch(() => null);
  const id = typeof data?.id === 'string' ? data.id : typeof data?.sub === 'string' ? data.sub : '';
  if (!id) {
    return null;
  }

  const user: AuthenticatedUser = {
    id,
    email: typeof data?.email === 'string' ? data.email : '',
  };

  if (cache.size >= MAX_CACHE_SIZE) {
    for (const [k, v] of cache) {
      if (v.expiresAt <= now) cache.delete(k);
    }
    if (cache.size >= MAX_CACHE_SIZE) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
  }

  const cacheExpiry = jwtExpMs !== null ? Math.min(now + CACHE_TTL_MS, jwtExpMs) : now + CACHE_TTL_MS;
  if (cacheExpiry > now) {
    cache.set(key, { user, expiresAt: cacheExpiry });
  }

  return user;
}

export async function requireAuth(
  req: Request,
): Promise<{ user: AuthenticatedUser; token: string } | { response: NextResponse }> {
  const authHeader = req.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();

  if (!token) {
    return {
      response: NextResponse.json(
        { error: 'Authentication required. Provide Authorization: Bearer <token>.' },
        { status: 401 },
      ),
    };
  }

  try {
    const user = await verifySupabaseToken(token);
    if (!user) {
      return {
        response: NextResponse.json({ error: 'Invalid or expired authentication token.' }, { status: 401 }),
      };
    }
    return { user, token };
  } catch (err: any) {
    if (err?.message === 'AUTH_NOT_CONFIGURED') {
      return {
        response: NextResponse.json({ error: 'Authentication service is not configured.' }, { status: 503 }),
      };
    }
    console.error('[auth] Failed to verify Supabase JWT:', err);
    return {
      response: NextResponse.json({ error: 'Authentication verification unavailable.' }, { status: 503 }),
    };
  }
}
