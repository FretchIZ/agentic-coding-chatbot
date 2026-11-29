import { NextResponse } from 'next/server';

const MISTRAL_API_URL = 'https://api.mistral.ai/v1/chat/completions';
const DEFAULT_MISTRAL_MODEL = 'mistral-small-latest';
const DEFAULT_MISTRAL_FALLBACK_MODEL = 'open-mistral-nemo';
const FALLBACK_STATUS_CODES = new Set([403, 404, 429]);

export interface MistralConfig {
  apiKey: string | undefined;
  testMode: boolean;
  primaryModel: string;
  fallbackModel: string;
}

export function getMistralConfig(): MistralConfig {
  const apiKey = process.env.MISTRAL_API_KEY?.trim();
  const primaryModel = process.env.MISTRAL_MODEL?.trim() || DEFAULT_MISTRAL_MODEL;
  const fallbackModel = process.env.MISTRAL_FALLBACK_MODEL?.trim() || DEFAULT_MISTRAL_FALLBACK_MODEL;

  return {
    apiKey,
    testMode: !apiKey || apiKey === 'test',
    primaryModel,
    fallbackModel,
  };
}

export class MistralApiError extends Error {
  status: number;
  upstreamStatus: number;
  retryAfter?: string;

  constructor(message: string, status: number, upstreamStatus: number, retryAfter?: string) {
    super(message);
    this.name = 'MistralApiError';
    this.status = status;
    this.upstreamStatus = upstreamStatus;
    this.retryAfter = retryAfter;
  }
}

function mapMistralError(upstreamStatus: number, retryAfter?: string): MistralApiError {
  switch (upstreamStatus) {
    case 400:
      return new MistralApiError('Invalid request parameters sent to AI provider.', 400, upstreamStatus);
    case 401:
      return new MistralApiError('AI provider authentication failed. Check server configuration.', 502, upstreamStatus);
    case 403:
      return new MistralApiError('AI provider rejected access to the configured model.', 502, upstreamStatus);
    case 404:
      return new MistralApiError('Configured AI model is unavailable.', 502, upstreamStatus);
    case 429:
      return new MistralApiError('AI provider rate limit exceeded. Please try again shortly.', 429, upstreamStatus, retryAfter);
    default:
      return new MistralApiError(
        upstreamStatus >= 500
          ? 'AI provider is temporarily unavailable. Please try again shortly.'
          : 'AI provider request failed.',
        upstreamStatus >= 500 ? 502 : 500,
        upstreamStatus,
      );
  }
}

export interface MistralChatOptions {
  messages: unknown[];
  tools?: unknown[];
  tool_choice?: string;
  max_tokens?: number;
  temperature?: number;
  stream?: boolean;
}

export async function callMistralChat(options: MistralChatOptions): Promise<{ response: Response; model: string }> {
  const config = getMistralConfig();
  if (!config.apiKey || config.testMode) {
    throw new MistralApiError('AI provider API key is not configured.', 503, 503);
  }

  const candidateModels = [config.primaryModel];
  if (config.fallbackModel && config.fallbackModel !== config.primaryModel) {
    candidateModels.push(config.fallbackModel);
  }

  let lastError: MistralApiError | null = null;

  for (let i = 0; i < candidateModels.length; i++) {
    const model = candidateModels[i];
    const hasNext = i < candidateModels.length - 1;

    const payload: Record<string, unknown> = {
      model,
      messages: options.messages,
      max_tokens: options.max_tokens ?? 8192,
      temperature: options.temperature ?? 0.7,
      stream: Boolean(options.stream),
    };

    if (options.tools && options.tools.length > 0) {
      payload.tools = options.tools;
      payload.tool_choice = options.tool_choice ?? 'auto';
    }

    let res: Response;
    try {
      res = await fetch(MISTRAL_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      console.error(`[mistral] Network error calling model ${model}:`, err);
      lastError = new MistralApiError('Unable to reach AI provider. Please try again shortly.', 502, 502);
      if (hasNext) continue;
      throw lastError;
    }

    if (res.ok) {
      return { response: res, model };
    }

    const retryAfter = res.headers.get('retry-after') || undefined;
    // Drain body to avoid leaking sockets; log internally without exposing raw API JSON to clients.
    const rawBody = await res.text().catch(() => '');
    console.warn(
      `[mistral] Model "${model}" failed with HTTP ${res.status}${hasNext && FALLBACK_STATUS_CODES.has(res.status) ? '; falling back to next model' : ''}. Body: ${rawBody.slice(0, 300)}`,
    );

    lastError = mapMistralError(res.status, retryAfter);

    if (hasNext && FALLBACK_STATUS_CODES.has(res.status)) {
      continue;
    }

    throw lastError;
  }

  throw lastError ?? new MistralApiError('AI provider request failed.', 502, 502);
}

export function mistralErrorResponse(err: unknown): NextResponse {
  if (err instanceof MistralApiError) {
    const headers: Record<string, string> = {};
    if (err.retryAfter) headers['Retry-After'] = err.retryAfter;
    return NextResponse.json({ error: err.message }, { status: err.status, headers });
  }
  console.error('[mistral] Unexpected error:', err);
  return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
}
