import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { NextResponse } from 'next/server';
import { scanProject, formatTree, searchCode, readFileLines, applyEdit } from '@/lib/codebase';
import { guardApiRoute } from '@/lib/api-guard';
import { callMistralChat, getMistralConfig, MistralApiError, mistralErrorResponse } from '@/lib/mistral';
import {
  isLocalExecutionEnabled,
  localExecutionDisabledResponse,
  resolveContainedPath,
  WorkspacePathError,
} from '@/lib/workspace';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const WORKSPACE = path.resolve(process.env.CODEBASE_PATH || process.cwd());

const SYSTEM_PROMPT = `You are an autonomous coding agent. Your job is to help the user with their codebase by:

1. **Exploring** — scan the project structure, read relevant files
2. **Planning** — explain what you will do before making changes
3. **Editing** — make targeted edits across files
4. **Testing** — run commands to verify changes
5. **Debugging** — if something fails, analyze the error and fix it

You have access to these tools:
- \`list_directory(path?)\` — show project structure
- \`read_file(path, startLine?, endLine?)\` — read file contents
- \`search_code(pattern, include?)\` — grep across files
- \`edit_file(file, oldString, newString)\` — make targeted edits
- \`write_file(path, content)\` — create or overwrite a file
- \`execute_command(command)\` — run terminal commands
- \`generate_image(prompt, width?, height?)\` — generate AI images
- \`read_multiple_files(paths)\` — read several files at once

Rules:
- ALWAYS explore before editing. Understand the codebase first.
- Show your plan before making changes.
- Make changes in small, verifiable steps.
- After editing, run tests or build commands to verify.
- If something fails, read the error and fix it.
- Be concise but thorough. Show the user what you changed.`;

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'list_directory',
      description: 'List the project directory structure',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Subdirectory path relative to workspace (optional)' } },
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
        properties: {
          path: { type: 'string', description: 'Relative file path' },
          startLine: { type: 'number', description: 'Starting line number (1-based, optional)' },
          endLine: { type: 'number', description: 'Ending line number (optional)' },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_multiple_files',
      description: 'Read multiple files at once for context',
      parameters: {
        type: 'object',
        properties: { paths: { type: 'array', items: { type: 'string' }, description: 'Array of relative file paths' } },
        required: ['paths'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_code',
      description: 'Search for a pattern across the codebase',
      parameters: {
        type: 'object',
        properties: {
          pattern: { type: 'string', description: 'Regex pattern to search for' },
          include: { type: 'array', items: { type: 'string' }, description: 'File extensions to include (e.g. [".ts", ".tsx"])' },
        },
        required: ['pattern'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'edit_file',
      description: 'Make a targeted edit in a file (find and replace)',
      parameters: {
        type: 'object',
        properties: {
          file: { type: 'string', description: 'Relative file path' },
          oldString: { type: 'string', description: 'The exact text to replace' },
          newString: { type: 'string', description: 'The replacement text' },
        },
        required: ['file', 'oldString', 'newString'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description: 'Create or overwrite a file',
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
  {
    type: 'function',
    function: {
      name: 'execute_command',
      description: 'Run a terminal command in the workspace',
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

function resolvePath(p: string): string {
  return resolveContainedPath(WORKSPACE, p);
}

async function callAgentMistral(messages: any[]): Promise<any> {
  const { response } = await callMistralChat({
    messages,
    tools: TOOLS,
    tool_choice: 'auto',
    max_tokens: 16384,
    temperature: 0.3,
    stream: false,
  });
  return response.json();
}

async function handleToolCall(tc: any): Promise<string> {
  const name = tc.function?.name;
  let args: any = {};
  try {
    args = JSON.parse(tc.function?.arguments || '{}');
  } catch {}

  try {
    switch (name) {
      case 'list_directory': {
        const target = args.path ? resolvePath(args.path) : WORKSPACE;
        const tree = scanProject(target);
        return tree ? formatTree(tree) : 'Could not list directory';
      }
      case 'read_file': {
        const full = resolvePath(args.path);
        const content = readFileLines(full, args.startLine || 1, args.endLine);
        return content !== null ? content : `File not found: ${args.path}`;
      }
      case 'read_multiple_files': {
        const parts: string[] = [];
        for (const p of args.paths || []) {
          try {
            const full = resolvePath(p);
            const content = readFileLines(full);
            parts.push(`=== ${p} ===\n${content || '(not found)'}`);
          } catch (err) {
            const msg = err instanceof WorkspacePathError ? err.message : 'Invalid path';
            parts.push(`=== ${p} ===\n(error: ${msg})`);
          }
        }
        return parts.join('\n\n');
      }
      case 'search_code': {
        const results = searchCode(WORKSPACE, args.pattern, args.include);
        if (results.length === 0) return 'No results found.';
        const grouped = new Map<string, { line: number; content: string }[]>();
        for (const r of results) {
          const rel = path.relative(WORKSPACE, r.file);
          if (!grouped.has(rel)) grouped.set(rel, []);
          grouped.get(rel)!.push({ line: r.line, content: r.content });
        }
        let out = `Found ${results.length} result(s):\n`;
        for (const [file, matches] of grouped) {
          out += `\n📄 ${file}\n`;
          for (const m of matches.slice(0, 5)) out += `  ${m.line}: ${m.content.slice(0, 120)}\n`;
          if (matches.length > 5) out += `  ... (+${matches.length - 5} more)\n`;
        }
        return out;
      }
      case 'edit_file': {
        const full = resolvePath(args.file);
        const result = applyEdit({ file: full, oldString: args.oldString, newString: args.newString });
        return result.ok ? `✅ Edited ${args.file}` : `❌ ${result.error}`;
      }
      case 'write_file': {
        const full = resolvePath(args.path);
        const dir = path.dirname(full);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(full, args.content ?? '', 'utf-8');
        return `✅ Written ${args.path} (${(args.content ?? '').length} bytes)`;
      }
      case 'execute_command': {
        try {
          const stdout = execSync(args.command, {
            cwd: WORKSPACE,
            timeout: 30000,
            encoding: 'utf-8',
            maxBuffer: 1024 * 1024,
          });
          return stdout.slice(0, 5000) || '(no output)';
        } catch (e: any) {
          return (e.stdout || '').slice(0, 5000) || (e.message || 'Command failed').slice(0, 5000);
        }
      }
      case 'generate_image': {
        const encoded = encodeURIComponent((args.prompt || 'image').slice(0, 500));
        const params = new URLSearchParams({ width: String(args.width || 1024), height: String(args.height || 1024) });
        const url = `https://image.pollinations.ai/prompt/${encoded}?${params}`;
        return `![${args.prompt}](${url})`;
      }
      default:
        return `Unknown tool: ${name}`;
    }
  } catch (err) {
    if (err instanceof WorkspacePathError) {
      return `❌ ${err.message}`;
    }
    return `❌ Tool execution failed`;
  }
}

export async function POST(req: Request) {
  const guard = await guardApiRoute(req, { bucket: 'code-agent', limit: 15 });
  if ('response' in guard) return guard.response;

  if (!isLocalExecutionEnabled()) {
    return localExecutionDisabledResponse();
  }

  try {
    const body = await req.json().catch(() => null);
    const messages = body?.messages;

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: 'Messages array is required.' }, { status: 400 });
    }

    const config = getMistralConfig();
    if (config.testMode) {
      return NextResponse.json({ content: '🤖 Coding agent active (test mode). Set MISTRAL_API_KEY for real execution.' });
    }

    const agentMessages: any[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      ...messages.map((m: any) => ({ role: m.role, content: m.content })),
    ];

    // Perform the first model call before opening the stream so upstream errors return proper HTTP status codes.
    const firstData = await callAgentMistral(agentMessages);
    const firstChoice = firstData.choices?.[0];
    if (!firstChoice) {
      return NextResponse.json({ error: 'No response from AI provider.' }, { status: 502 });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        let turn = 1;
        const MAX_TURNS = 25;

        try {
          let currentChoice = firstChoice;

          while (turn <= MAX_TURNS) {
            const msg = currentChoice.message;
            agentMessages.push(msg);

            if (!msg.tool_calls || msg.tool_calls.length === 0) {
              controller.enqueue(encoder.encode(msg.content || ''));
              break;
            }

            for (const tc of msg.tool_calls) {
              controller.enqueue(encoder.encode(`\n\`\`\`tool_call\n🛠️ ${tc.function?.name}...\n\`\`\`\n`));
            }

            for (const tc of msg.tool_calls) {
              const result = await handleToolCall(tc);
              agentMessages.push({ role: 'tool', name: tc.function?.name, content: result, tool_call_id: tc.id });
              controller.enqueue(encoder.encode(`\n\`\`\`tool_result\n${result.slice(0, 1000)}\n\`\`\`\n`));
            }

            if (turn >= MAX_TURNS) {
              controller.enqueue(encoder.encode('\n\n*Reached maximum tool call turns.*'));
              break;
            }

            turn++;
            const nextData = await callAgentMistral(agentMessages);
            currentChoice = nextData.choices?.[0];
            if (!currentChoice) {
              controller.enqueue(encoder.encode('\n\nNo further response from model.'));
              break;
            }
          }

          controller.close();
        } catch (e: unknown) {
          const message = e instanceof MistralApiError ? e.message : 'An error occurred during agent execution.';
          controller.enqueue(encoder.encode(`\n\nError: ${message}`));
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
    });
  } catch (err) {
    return mistralErrorResponse(err);
  }
}
