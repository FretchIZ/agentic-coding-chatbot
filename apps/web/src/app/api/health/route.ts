import { NextResponse } from 'next/server';
import { getPrisma } from '@codeagent/database';
import { getMistralConfig } from '@/lib/mistral';
import { isSupabaseAuthConfigured } from '@/lib/server-auth';
import { isUpstashConfigured } from '@/lib/rate-limit';
import { isLocalExecutionEnabled } from '@/lib/workspace';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const mistral = getMistralConfig();
  const dbConfigured = Boolean(process.env.DATABASE_URL);
  let dbStatus: 'connected' | 'unconfigured' | 'error' = dbConfigured ? 'connected' : 'unconfigured';

  if (dbConfigured) {
    try {
      const p = getPrisma();
      await p.$queryRaw`SELECT 1`;
    } catch {
      dbStatus = 'error';
    }
  }

  const degraded = dbStatus === 'error';

  return NextResponse.json(
    {
      status: degraded ? 'degraded' : 'ok',
      timestamp: new Date().toISOString(),
      model: {
        provider: 'Mistral AI',
        primary: mistral.primaryModel,
        fallback: mistral.fallbackModel,
        configured: !mistral.testMode,
      },
      services: {
        database: {
          configured: dbConfigured,
          status: dbStatus,
        },
        auth: {
          configured: isSupabaseAuthConfigured(),
        },
        rateLimit: {
          backend: isUpstashConfigured() ? 'upstash' : 'memory',
        },
        localExecution: {
          enabled: isLocalExecutionEnabled(),
        },
        webSearch: {
          enabled: true,
        },
      },
    },
    { status: degraded ? 503 : 200 },
  );
}
