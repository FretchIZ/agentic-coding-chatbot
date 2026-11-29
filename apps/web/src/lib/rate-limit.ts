import { NextResponse } from 'next/server';

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
  backend: 'upstash' | 'memory';
}

interface MemoryBucket {
  count: number;
  resetAt: number;
}

const DEFAULT_WINDOW_MS = 60_000;
const MAX_MEMORY_ENTRIES = 5_000;

const globalForRateLimit = globalThis as unknown as {
  __saiRateLimitStore?: Map<string, MemoryBucket>;
};

function getMemoryStore(): Map<string, MemoryBucket> {
  if (!globalForRateLimit.__saiRateLimitStore) {
    globalForRateLimit.__saiRateLimitStore = new Map();
  }
  return globalForRateLimit.__saiRateLimitStore;
}

function getUpstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, '');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url, token };
}

export function isUpstashConfigured(): boolean {
  return getUpstashConfig() !== null;
}

async function checkUpstashRateLimit(
  userId: string,
  bucket: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult | null> {
  const config = getUpstashConfig();
  if (!config) return null;

  const now = Date.now();
  const windowId = Math.floor(now / windowMs);
  const resetAt = (windowId + 1) * windowMs;
  const ttlSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000) + 1);
  const redisKey = `rl:${bucket}:${userId}:${windowId}`;

  try {
    const res = await fetch(`${config.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', redisKey],
        ['EXPIRE', redisKey, ttlSeconds],
      ]),
      cache: 'no-store',
    });

    if (!res.ok) {
      console.warn(`[rate-limit] Upstash returned HTTP ${res.status}; falling back to in-memory limiter.`);
      return null;
    }

    const payload = await res.json();
    const count = Number(payload?.[0]?.result);
    if (!Number.isFinite(count)) {
      return null;
    }

    const remaining = Math.max(0, limit - count);
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));

    return {
      allowed: count <= limit,
      limit,
      remaining,
      resetAt,
      retryAfterSeconds,
      backend: 'upstash',
    };
  } catch (err) {
    console.warn('[rate-limit] Upstash request failed; falling back to in-memory limiter:', err);
    return null;
  }
}

function checkMemoryRateLimit(
  userId: string,
  bucket: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const store = getMemoryStore();
  const now = Date.now();
  const key = `${bucket}:${userId}`;

  if (store.size > MAX_MEMORY_ENTRIES) {
    for (const [k, v] of store) {
      if (v.resetAt <= now) store.delete(k);
    }
  }

  let entry = store.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowMs };
    store.set(key, entry);
  }

  entry.count += 1;
  const remaining = Math.max(0, limit - entry.count);
  const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

  return {
    allowed: entry.count <= limit,
    limit,
    remaining,
    resetAt: entry.resetAt,
    retryAfterSeconds,
    backend: 'memory',
  };
}

export async function checkRateLimit(
  userId: string,
  bucket: string,
  limit = 60,
  windowMs = DEFAULT_WINDOW_MS,
): Promise<RateLimitResult> {
  const upstashResult = await checkUpstashRateLimit(userId, bucket, limit, windowMs);
  if (upstashResult) return upstashResult;
  return checkMemoryRateLimit(userId, bucket, limit, windowMs);
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.resetAt / 1000)),
  };
}

export function rateLimitResponse(result: RateLimitResult): NextResponse {
  return NextResponse.json(
    { error: 'Rate limit exceeded. Please try again later.' },
    {
      status: 429,
      headers: {
        ...rateLimitHeaders(result),
        'Retry-After': String(result.retryAfterSeconds),
      },
    },
  );
}
