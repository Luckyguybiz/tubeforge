/**
 * POST /api/atlas/chat — Server-Sent Events streaming chat endpoint.
 *
 * Flow:
 *   1. Authenticate via NextAuth.
 *   2. Validate body (zod).
 *   3. Rate-limit per user (messages/hour) + token budget (input/day).
 *   4. Load conversation history from Prisma (last 20 messages).
 *   5. Iterate the tool loop. Each iteration:
 *      a) Stream text deltas from Anthropic.
 *      b) On tool_use stop, emit tool_use_start/end events and run
 *         executor in parallel.
 *      c) Feed tool_results back and continue.
 *   6. On done: persist assistant message + token usage.
 *
 * v1 simplification: text streaming uses the SDK's MessageStream helper
 * which exposes incremental text via the `text` event. We buffer those
 * into a queue that the outer async generator drains.
 */

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/server/auth';
import { db } from '@/server/db';
import { rateLimit } from '@/lib/rate-limit';
import {
  ATLAS_MODEL,
  AtlasConfigError,
  getAnthropicClient,
  getLimitsForPlan,
} from '@/server/atlas/anthropic-client';
import { getSystemPromptBlocks } from '@/server/atlas/system-prompt';
import { ATLAS_TOOLS } from '@/server/atlas/tools';
import { executeAtlasTool } from '@/server/atlas/executor';
import { ToolError } from '@/server/atlas/tool-error';
import { buildAnthropicHistory } from '@/server/atlas/history';
import {
  createSSEStream,
  SSE_HEADERS,
  type AtlasStreamEvent,
} from '@/server/atlas/sse';
import type Anthropic from '@anthropic-ai/sdk';
import type { Session } from 'next-auth';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const BodySchema = z.object({
  conversationId: z.string().trim().min(1).max(60),
  message: z.string().trim().min(1).max(4000),
  context: z.object({ route: z.string().max(200).optional() }).partial().optional(),
});

const MAX_ITERATIONS = 8;
const HISTORY_LIMIT = 20;
const MAX_TOKENS_PER_TURN = 1500;

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonError(401, 'UNAUTHORIZED', 'Sign in to chat with Atlas.');
  }
  const userId = session.user.id;

  let parsed: z.infer<typeof BodySchema>;
  try {
    const raw = await req.json();
    parsed = BodySchema.parse(raw);
  } catch (e) {
    return jsonError(400, 'BAD_REQUEST', 'Invalid request body.', {
      issues: e instanceof z.ZodError ? e.issues : undefined,
    });
  }

  const limits = getLimitsForPlan((session.user as { plan?: string }).plan);

  // Rate limit — messages per hour
  const msgRate = await rateLimit({
    identifier: `atlas:msg:${userId}`,
    limit: limits.messagesPerHour,
    window: 3600,
  });
  if (!msgRate.success) {
    return jsonError(429, 'RATE_LIMITED', 'Atlas message rate limit reached.', {
      resetAt: msgRate.reset,
    });
  }

  // Token budget — input tokens per day
  const today = todayUtcDate();
  const usage = await db.atlasUsageDaily.findUnique({
    where: { userId_date: { userId, date: today } },
    select: { inputTokens: true },
  });
  if ((usage?.inputTokens ?? 0) >= limits.tokensPerDay) {
    return jsonError(429, 'TOKEN_BUDGET', 'Daily Atlas budget used up.', {
      resetAt: tomorrowUtcMs(),
    });
  }

  // Anthropic client
  let client: ReturnType<typeof getAnthropicClient>;
  try {
    client = getAnthropicClient();
  } catch (e) {
    if (e instanceof AtlasConfigError) {
      return jsonError(503, 'SERVICE_UNAVAILABLE', e.message);
    }
    throw e;
  }

  // Conversation + user message persistence (verify ownership before mutating)
  const existingConversation = await db.atlasConversation.findUnique({
    where: { id: parsed.conversationId },
    select: { id: true, userId: true },
  });
  if (existingConversation && existingConversation.userId !== userId) {
    return jsonError(403, 'FORBIDDEN', 'Conversation belongs to another user.');
  }
  let conversation: { id: string };
  let userMessage: { id: string };
  if (existingConversation) {
    const [updatedConv, createdMsg] = await Promise.all([
      db.atlasConversation.update({
        where: { id: existingConversation.id },
        data: { updatedAt: new Date() },
        select: { id: true },
      }),
      db.atlasMessage.create({
        data: {
          conversationId: existingConversation.id,
          userId,
          role: 'user',
          content: [{ type: 'text', text: parsed.message }],
        },
        select: { id: true },
      }),
    ]);
    conversation = updatedConv;
    userMessage = createdMsg;
  } else {
    try {
      conversation = await db.atlasConversation.create({
        data: {
          id: parsed.conversationId,
          userId,
          title: parsed.message.slice(0, 60),
        },
        select: { id: true },
      });
    } catch (e) {
      const isUnique =
        e && typeof e === 'object' && 'code' in e && (e as { code: string }).code === 'P2002';
      if (!isUnique) throw e;
      const raced = await db.atlasConversation.findUnique({
        where: { id: parsed.conversationId },
        select: { id: true, userId: true },
      });
      if (!raced || raced.userId !== userId) {
        return jsonError(403, 'FORBIDDEN', 'Conversation belongs to another user.');
      }
      conversation = await db.atlasConversation.update({
        where: { id: raced.id },
        data: { updatedAt: new Date() },
        select: { id: true },
      });
    }
    userMessage = await db.atlasMessage.create({
      data: {
        conversationId: conversation.id,
        userId,
        role: 'user',
        content: [{ type: 'text', text: parsed.message }],
      },
      select: { id: true },
    });
  }

  // Build context — last 20 messages (newest first → reverse for chrono)
  const history = await db.atlasMessage.findMany({
    where: { conversationId: conversation.id },
    orderBy: { createdAt: 'desc' },
    take: HISTORY_LIMIT,
    select: { role: true, content: true },
  });
  const historyAsc = history.reverse();

  const anthropicMessages = buildAnthropicHistory(historyAsc);

  // Combine request abort signal and SSE reader cancellation into a single
  // AbortController so either client disconnect OR ReadableStream.cancel()
  // immediately aborts any in-flight Anthropic stream even between yields.
  const turnAbort = new AbortController();
  const onReqAbort = () => turnAbort.abort();
  if (req.signal.aborted) {
    turnAbort.abort();
  } else {
    req.signal.addEventListener('abort', onReqAbort, { once: true });
  }

  // Run the streaming tool loop
  const stream = createSSEStream(
    runAtlasTurn({
      client,
      userId,
      session,
      conversationId: conversation.id,
      userMessageId: userMessage.id,
      messages: anthropicMessages,
      signal: turnAbort.signal,
      onDone: () => req.signal.removeEventListener('abort', onReqAbort),
    }),
    { onCancel: () => turnAbort.abort() },
  );

  return new Response(stream, { headers: SSE_HEADERS });
}

/* ════════════════════════════════════════════════════════════════════
   Tool-loop generator
   ════════════════════════════════════════════════════════════════════ */

async function* runAtlasTurn(opts: {
  client: ReturnType<typeof getAnthropicClient>;
  userId: string;
  session: Session;
  conversationId: string;
  userMessageId: string;
  messages: Anthropic.MessageParam[];
  signal?: AbortSignal;
  onDone?: () => void;
}): AsyncGenerator<AtlasStreamEvent, void, unknown> {
  const assistantMessageId = generatedId();
  yield {
    type: 'meta',
    data: {
      conversationId: opts.conversationId,
      userMessageId: opts.userMessageId,
      assistantMessageId,
    },
  };

  let messages = [...opts.messages];
  const finalAssistantContent: Anthropic.ContentBlock[] = [];
  const usageAccum = { input: 0, output: 0, cache_read: 0, cache_write: 0 };
  let stopReason: string | null = null;
  let usagePersisted = false;
  let activeStream: ReturnType<typeof opts.client.messages.stream> | null = null;

  const persistUsage = async () => {
    if (usagePersisted) return;
    if (usageAccum.input === 0 && usageAccum.output === 0 && usageAccum.cache_read === 0) return;
    usagePersisted = true;
    const today = todayUtcDate();
    await db.atlasUsageDaily.upsert({
      where: { userId_date: { userId: opts.userId, date: today } },
      update: {
        inputTokens: { increment: usageAccum.input },
        outputTokens: { increment: usageAccum.output },
        cacheReads: { increment: usageAccum.cache_read },
      },
      create: {
        userId: opts.userId,
        date: today,
        inputTokens: usageAccum.input,
        outputTokens: usageAccum.output,
        cacheReads: usageAccum.cache_read,
      },
    });
  };

  try {
    for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
      if (opts.signal?.aborted) return;

      // Use streaming API to emit text deltas live. The stream helper
      // exposes `.on('text', cb)` and a final `.finalMessage()`.
      const stream = opts.client.messages.stream(
        {
          model: ATLAS_MODEL,
          max_tokens: MAX_TOKENS_PER_TURN,
          system: getSystemPromptBlocks(),
          tools: ATLAS_TOOLS,
          messages,
        },
        opts.signal ? { signal: opts.signal } : undefined,
      );
      activeStream = stream;

      // Register 'abort' listener and synchronously attach a rejection handler
      // to `stream.done()` so MessageStream._emit('abort'|'error') never
      // executes bare Promise.reject(error) (which crashes Node 22).
      // Event-driven wakeup signal eliminates 25ms busy-polling while keeping
      // 0ms token emission latency and instant abort responsiveness.
      const deltaQueue: string[] = [];
      let qHead = 0;
      let streamFinished = false;
      let streamAborted = false;
      let streamError: unknown = null;
      let wake: (() => void) | null = null;
      const notify = () => {
        const fn = wake;
        wake = null;
        fn?.();
      };

      stream.on('text', (delta: string) => {
        deltaQueue.push(delta);
        notify();
      });
      stream.on('abort', () => {
        streamAborted = true;
        streamFinished = true;
        notify();
      });
      stream.on('error', (err: unknown) => {
        streamError = err;
        notify();
      });
      stream.on('end', () => {
        streamFinished = true;
        notify();
      });
      void (stream as { done?: () => Promise<void> }).done?.().catch(() => undefined);

      const onIterAbort = () => {
        stream.abort?.();
        notify();
      };
      if (opts.signal) {
        if (opts.signal.aborted) {
          onIterAbort();
        } else {
          opts.signal.addEventListener('abort', onIterAbort, { once: true });
        }
      }

      try {
        // Pump deltas reactively until the stream ends, errors, or aborts.
        while (!streamFinished && !streamError) {
          if (opts.signal?.aborted) {
            stream.abort?.();
            activeStream = null;
            return;
          }
          if (qHead < deltaQueue.length) {
            const delta = deltaQueue[qHead++]!;
            if (qHead === deltaQueue.length) {
              deltaQueue.length = 0;
              qHead = 0;
            }
            yield { type: 'text_delta', data: { delta } };
          } else {
            await new Promise<void>((resolve) => {
              if (
                qHead < deltaQueue.length ||
                streamFinished ||
                streamError ||
                opts.signal?.aborted
              ) {
                resolve();
              } else {
                wake = resolve;
              }
            });
          }
        }
        // Drain any remaining buffered deltas
        while (qHead < deltaQueue.length && !opts.signal?.aborted && !streamAborted) {
          yield { type: 'text_delta', data: { delta: deltaQueue[qHead++]! } };
        }
      } finally {
        opts.signal?.removeEventListener('abort', onIterAbort);
      }

      if (opts.signal?.aborted || streamAborted) {
        activeStream = null;
        return;
      }

      if (streamError) {
        activeStream = null;
        const message = streamError instanceof Error ? streamError.message : String(streamError);
        yield {
          type: 'error',
          data: { code: 'STREAM_ERROR', message, retriable: true },
        };
        return;
      }

      const finalMessage = await stream.finalMessage();
      activeStream = null;

      // Track usage
      if (finalMessage.usage) {
        usageAccum.input += finalMessage.usage.input_tokens || 0;
        usageAccum.output += finalMessage.usage.output_tokens || 0;
        usageAccum.cache_read +=
          (finalMessage.usage as { cache_read_input_tokens?: number }).cache_read_input_tokens || 0;
        usageAccum.cache_write +=
          (finalMessage.usage as { cache_creation_input_tokens?: number }).cache_creation_input_tokens || 0;
        yield { type: 'usage', data: { ...usageAccum } };
      }

      // Capture content for persistence
      for (const block of finalMessage.content) {
        finalAssistantContent.push(block as Anthropic.ContentBlock);
      }

      stopReason = finalMessage.stop_reason;
      if (stopReason !== 'tool_use') break;

      // Run tool_use blocks
      const toolUseBlocks = finalMessage.content.filter(
        (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use',
      );

      // Emit all tool_use_start events up-front, then execute tools concurrently
      // while preserving deterministic tool_results ordering for Anthropic.
      for (const tu of toolUseBlocks) {
        if (opts.signal?.aborted) return;
        yield {
          type: 'tool_use_start',
          data: { id: tu.id, name: tu.name, args: tu.input },
        };
      }

      const settledTools = await Promise.all(
        toolUseBlocks.map(async (tu) => {
          const t0 = Date.now();
          try {
            const result = await executeAtlasTool(tu.name, tu.input, {
              userId: opts.userId,
              session: opts.session,
            });
            return {
              id: tu.id,
              ok: true as const,
              durationMs: Date.now() - t0,
              toolResult: {
                type: 'tool_result' as const,
                tool_use_id: tu.id,
                content: [{ type: 'text' as const, text: JSON.stringify(result) }],
              },
            };
          } catch (e) {
            const isExpected = e instanceof ToolError;
            const message = e instanceof Error ? e.message : String(e);
            return {
              id: tu.id,
              ok: false as const,
              isExpected,
              message,
              durationMs: Date.now() - t0,
              toolResult: {
                type: 'tool_result' as const,
                tool_use_id: tu.id,
                is_error: true,
                content: [{ type: 'text' as const, text: message }],
              },
            };
          }
        }),
      );

      if (opts.signal?.aborted) return;

      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const item of settledTools) {
        toolResults.push(item.toolResult);
        if (item.ok) {
          yield {
            type: 'tool_use_end',
            data: { id: item.id, ok: true, durationMs: item.durationMs },
          };
        } else {
          yield {
            type: 'tool_use_end',
            data: { id: item.id, ok: false, durationMs: item.durationMs, error: item.message },
          };
          if (!item.isExpected) {
            // Unexpected — still feed back to Claude but log + signal
            // a failure to the client.
            yield {
              type: 'error',
              data: { code: 'TOOL_ERROR', message: item.message, retriable: false },
            };
          }
        }
      }

      // Feed assistant turn + tool results into next iteration
      messages = [
        ...messages,
        { role: 'assistant', content: finalMessage.content as never },
        { role: 'user', content: toolResults },
      ];
    }

    // Persist assistant turn + usage
    try {
      if (finalAssistantContent.length > 0) {
        await db.atlasMessage.create({
          data: {
            id: assistantMessageId,
            conversationId: opts.conversationId,
            userId: opts.userId,
            role: 'assistant',
            content: finalAssistantContent as never,
            usage: usageAccum,
          },
        });
      }
      await persistUsage();
    } catch {
      // Persistence failure shouldn't block the stream's `done` event.
    }

    yield {
      type: 'done',
      data: { stopReason, totalUsage: usageAccum },
    };
  } finally {
    opts.onDone?.();
    // Abort any still-active Anthropic stream if the SSE reader cancelled mid-turn.
    if (activeStream) {
      try {
        activeStream.abort?.();
      } catch {
        // Already aborted or ended
      }
      activeStream = null;
    }
    // Always record accumulated token usage even if a later iteration errored or aborted.
    try {
      await persistUsage();
    } catch {
      // Best-effort usage accounting
    }
  }
}

/* ── helpers ──────────────────────────────────────────────────── */

function jsonError(
  status: number,
  code: string,
  message: string,
  extra?: Record<string, unknown>,
) {
  return NextResponse.json(
    { error: { code, message, ...extra } },
    { status },
  );
}

function todayUtcDate(): Date {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function tomorrowUtcMs(): number {
  return todayUtcDate().getTime() + 24 * 3600_000;
}

function generatedId(): string {
  // Client-friendly assistant message id. Persistence uses this same
  // id so the client's optimistic state and server state line up.
  return (
    'atlas_' +
    Date.now().toString(36) +
    Math.random().toString(36).slice(2, 9)
  );
}
