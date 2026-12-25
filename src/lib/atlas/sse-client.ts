/**
 * SSE parser and streaming fetch client for POST /api/atlas/chat.
 */

import type { AtlasErrorPayload, AtlasSseEvent } from './types';

const VALID_EVENT_TYPES = new Set([
  'meta',
  'text_delta',
  'tool_use_start',
  'tool_use_end',
  'usage',
  'done',
  'error',
]);

export class AtlasStreamError extends Error {
  status?: number;
  code: string;
  retriable?: boolean;
  resetAt?: number;

  constructor(
    message: string,
    opts: { status?: number; code?: string; retriable?: boolean; resetAt?: number } = {},
  ) {
    super(message);
    this.name = 'AtlasStreamError';
    this.status = opts.status;
    this.code = opts.code ?? 'STREAM_ERROR';
    this.retriable = opts.retriable;
    this.resetAt = opts.resetAt;
  }
}

/**
 * Parse complete SSE frames from a buffered string, returning parsed events
 * and any trailing incomplete frame buffer.
 */
export function parseSseChunk(buffer: string): {
  events: AtlasSseEvent[];
  rest: string;
} {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const frames = normalized.split('\n\n');
  const rest = frames.pop() ?? '';
  const events: AtlasSseEvent[] = [];

  for (const frame of frames) {
    const trimmed = frame.trim();
    if (!trimmed) continue;

    let eventType = 'message';
    const dataLines: string[] = [];

    for (const line of frame.split('\n')) {
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        eventType = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (!VALID_EVENT_TYPES.has(eventType) || dataLines.length === 0) {
      continue;
    }

    const rawJson = dataLines.join('\n');
    try {
      const data = JSON.parse(rawJson);
      events.push({ type: eventType, data } as AtlasSseEvent);
    } catch {
      // Ignore malformed JSON frames rather than tearing down the whole stream
    }
  }

  return { events, rest };
}

export interface StreamAtlasChatOptions {
  conversationId: string;
  message: string;
  context?: { route?: string };
  signal?: AbortSignal;
  onEvent: (event: AtlasSseEvent) => void;
  fetchFn?: typeof fetch;
}

export async function streamAtlasChat(opts: StreamAtlasChatOptions): Promise<void> {
  const fetchImpl = opts.fetchFn ?? fetch;
  const res = await fetchImpl('/api/atlas/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({
      conversationId: opts.conversationId,
      message: opts.message,
      context: opts.context,
    }),
    signal: opts.signal,
  });

  if (!res.ok) {
    let payload: Partial<AtlasErrorPayload> | undefined;
    try {
      const body = await res.json();
      payload = body?.error;
    } catch {
      // Non-JSON error response
    }
    throw new AtlasStreamError(
      payload?.message || `Atlas request failed (${res.status})`,
      {
        status: res.status,
        code: payload?.code || `HTTP_${res.status}`,
        retriable: res.status >= 500,
        resetAt: payload?.resetAt,
      },
    );
  }

  if (!res.body) {
    throw new AtlasStreamError('Empty response stream from Atlas.', {
      code: 'EMPTY_STREAM',
      retriable: true,
    });
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const { events, rest } = parseSseChunk(buffer);
      buffer = rest;
      for (const evt of events) {
        opts.onEvent(evt);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      const { events } = parseSseChunk(`${buffer}\n\n`);
      for (const evt of events) {
        opts.onEvent(evt);
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Reader already released
    }
  }
}
