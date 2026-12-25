/**
 * Client-side types & helpers for Atlas AI streaming chat.
 *
 * Mirrors the SSE protocol emitted by POST /api/atlas/chat and the
 * persistence shapes returned by trpc.atlas.* procedures.
 */

export type AtlasRole = 'user' | 'assistant';

export type AtlasToolCallStatus = 'running' | 'done' | 'error';

export interface AtlasToolCallState {
  id: string;
  name: string;
  args?: unknown;
  status: AtlasToolCallStatus;
  durationMs?: number;
  error?: string;
}

export interface AtlasUsage {
  input: number;
  output: number;
  cache_read: number;
  cache_write: number;
}

export interface AtlasMessageItem {
  id: string;
  role: AtlasRole;
  text: string;
  toolCalls?: AtlasToolCallState[];
  usage?: AtlasUsage | null;
  createdAt: string;
  error?: string;
  streaming?: boolean;
}

export interface AtlasConversationSummary {
  id: string;
  title: string | null;
  archived: boolean;
  createdAt: string | Date;
  updatedAt: string | Date;
  _count?: { messages: number };
}

export interface AtlasErrorPayload {
  code: string;
  message: string;
  retriable?: boolean;
  resetAt?: number;
  issues?: unknown;
}

export type AtlasSseEvent =
  | {
      type: 'meta';
      data: {
        conversationId: string;
        userMessageId: string;
        assistantMessageId: string;
      };
    }
  | { type: 'text_delta'; data: { delta: string } }
  | {
      type: 'tool_use_start';
      data: { id: string; name: string; args?: unknown };
    }
  | {
      type: 'tool_use_end';
      data: { id: string; ok: boolean; durationMs: number; error?: string };
    }
  | { type: 'usage'; data: AtlasUsage }
  | {
      type: 'done';
      data: { stopReason: string | null; totalUsage: AtlasUsage };
    }
  | { type: 'error'; data: AtlasErrorPayload };

export type AtlasToolName =
  | 'get_jobs'
  | 'get_job'
  | 'get_channel'
  | 'get_heatmap'
  | 'get_health_score'
  | 'get_webhooks_health'
  | 'search_user_video_titles';

export function createConversationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `atlas_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  }
  return `atlas_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Extract displayable text and tool calls from stored Anthropic JSON content blocks.
 */
export function extractTextFromContentBlocks(content: unknown): {
  text: string;
  toolCalls: AtlasToolCallState[];
} {
  if (typeof content === 'string') {
    return { text: content, toolCalls: [] };
  }
  if (!Array.isArray(content)) {
    return { text: '', toolCalls: [] };
  }
  const textParts: string[] = [];
  const toolCalls: AtlasToolCallState[] = [];
  for (const block of content) {
    if (!block || typeof block !== 'object') continue;
    const b = block as Record<string, unknown>;
    if (b.type === 'text' && typeof b.text === 'string') {
      textParts.push(b.text);
    } else if (b.type === 'tool_use' && typeof b.id === 'string' && typeof b.name === 'string') {
      toolCalls.push({
        id: b.id,
        name: b.name,
        args: b.input,
        status: 'done',
      });
    }
  }
  return {
    text: textParts.join('\n\n').trim(),
    toolCalls,
  };
}
