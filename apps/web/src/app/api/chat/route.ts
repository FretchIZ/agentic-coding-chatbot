import { NextResponse } from 'next/server';
import { searchWeb } from '@/lib/search';
import { guardApiRoute } from '@/lib/api-guard';
import { callMistralChat, getMistralConfig, mistralErrorResponse } from '@/lib/mistral';
import { isLocalExecutionEnabled } from '@/lib/workspace';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const LOCAL_EXECUTION_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'execute_command',
      description: 'Execute a terminal command in the workspace',
      parameters: {
        type: 'object',
        properties: { command: { type: 'string', description: 'The command to run' } },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Read a file from the workspace',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Relative file path' } },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description: 'Write content to a file in the workspace',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative file path' },
          content: { type: 'string', description: 'File content' },
        },
        required: ['path', 'content'],
      },
    },
  },
];

const SAFE_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'generate_image',
      description: 'Generate an AI image from a text prompt',
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string', description: 'Detailed image description' },
          width: { type: 'number', description: 'Image width in pixels (default 1024)' },
          height: { type: 'number', description: 'Image height in pixels (default 1024)' },
        },
        required: ['prompt'],
      },
    },
  },
];

function getActiveTools() {
  return isLocalExecutionEnabled() ? [...LOCAL_EXECUTION_TOOLS, ...SAFE_TOOLS] : SAFE_TOOLS;
}

function getBase(): string {
  return `http://localhost:${process.env.PORT || 3000}`;
}

async function executeToolCall(tc: any, authToken: string): Promise<string> {
  const name = tc.function?.name;
  let args: any = {};
  try {
    args = JSON.parse(tc.function?.arguments || '{}');
  } catch {}

  if (name === 'generate_image') {
    const encoded = encodeURIComponent((args.prompt || 'image').slice(0, 500));
    const params = new URLSearchParams({ width: String(args.width || 1024), height: String(args.height || 1024) });
    const url = `https://image.pollinations.ai/prompt/${encoded}?${params}`;
    return `![${args.prompt}](${url})`;
  }

  if (name === 'execute_command' || name === 'read_file' || name === 'write_file') {
    if (!isLocalExecutionEnabled()) {
      return 'Local execution is disabled in this environment.';
    }

    const base = getBase();
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    };

    if (name === 'execute_command') {
      const res = await fetch(`${base}/api/execute`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ command: args.command }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return `Error: ${data.error || 'Command execution failed'}`;
      return [
        `Exit: ${data.exitCode || 0}`,
        data.stdout && `STDOUT:\n${data.stdout}`,
        data.stderr && `STDERR:\n${data.stderr}`,
        `(took ${data.elapsed || 0}ms)`,
      ]
        .filter(Boolean)
        .join('\n');
    }

    if (name === 'read_file') {
      const res = await fetch(`${base}/api/execute?path=${encodeURIComponent(args.path || '')}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        return `Error: ${data.error || 'file not found'}`;
      }
      const data = await res.json();
      return data.content || '(empty)';
    }

    if (name === 'write_file') {
      const res = await fetch(`${base}/api/execute`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ path: args.path, content: args.content }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        return `Error: ${data.error || 'Failed to write file'}`;
      }
      return `Written: ${args.path}`;
    }
  }

  return `Unknown tool: ${name}`;
}

export async function POST(req: Request) {
  const guard = await guardApiRoute(req, { bucket: 'chat', limit: 30 });
  if ('response' in guard) return guard.response;

  try {
    const body = await req.json().catch(() => null);
    const messages = body?.messages;
    const webSearch = Boolean(body?.webSearch);
    const execute = Boolean(body?.execute);

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: 'Messages array is required.' }, { status: 400 });
    }

    const config = getMistralConfig();
    if (config.testMode) {
      return NextResponse.json({ content: mockResponse(messages) });
    }

    let mistralMessages: any[] = messages.map((m: any) => ({ role: m.role, content: m.content }));

    if (webSearch && messages.length > 0) {
      const last = messages[messages.length - 1]?.content;
      if (last) {
        const results = await searchWeb(last);
        if (results) {
          mistralMessages = [
            { role: 'system', content: `Web search results:\n${results}\n\nAnswer based on these.` },
            ...mistralMessages,
          ];
        }
      }
    }

    const activeTools = getActiveTools();

    if (!execute) {
      const { response } = await callMistralChat({
        messages: mistralMessages,
        tools: activeTools,
        tool_choice: 'auto',
        max_tokens: 8192,
        temperature: 0.7,
        stream: true,
      });

      if (!response.body) {
        return NextResponse.json({ error: 'Empty response from AI provider.' }, { status: 502 });
      }
      return new Response(response.body, {
        headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
      });
    }

    let turn = 0;
    const MAX_TURNS = 10;

    while (turn < MAX_TURNS) {
      turn++;
      const { response } = await callMistralChat({
        messages: mistralMessages,
        tools: activeTools,
        tool_choice: 'auto',
        max_tokens: 8192,
        temperature: 0.7,
        stream: false,
      });

      const data = await response.json();
      const choice = data.choices?.[0];
      if (!choice) {
        return NextResponse.json({ error: 'No response from AI provider.' }, { status: 502 });
      }

      const msg = choice.message;
      mistralMessages.push(msg);

      if (!msg.tool_calls || msg.tool_calls.length === 0) {
        const text = msg.content || '';
        const encoder = new TextEncoder();
        const readable = new ReadableStream({
          async start(controller) {
            controller.enqueue(encoder.encode(text));
            controller.close();
          },
        });
        return new Response(readable, {
          headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
        });
      }

      for (const tc of msg.tool_calls) {
        const result = await executeToolCall(tc, guard.token);
        mistralMessages.push({ role: 'tool', name: tc.function?.name, content: result, tool_call_id: tc.id });
      }
    }

    return NextResponse.json({ content: 'Reached maximum tool call turns.' });
  } catch (err) {
    return mistralErrorResponse(err);
  }
}

function mockResponse(messages: any[]) {
  const last = messages[messages.length - 1]?.content || '';
  return [`Mock: "${last.slice(0, 100)}..."`, '', '```\n# Test mode - set MISTRAL_API_KEY\n```'].join('\n');
}
