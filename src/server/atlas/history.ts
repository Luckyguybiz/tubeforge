/**
 * Reconstruct Anthropic Messages API-valid conversation history from
 * persisted AtlasMessage rows.
 *
 * Persisted assistant turns keep `tool_use` blocks so the UI can render
 * historical tool badges, while `tool_result` turns live only inside the
 * live loop. Replaying bare `tool_use` blocks without immediately following
 * `tool_result` blocks causes Anthropic to reject turn 2+ with HTTP 400.
 *
 * We also enforce:
 *   - First message must be `role: 'user'` (when the 20-message window
 *     starts on an assistant message).
 *   - Strict role alternation (merging consecutive same-role messages left
 *     behind when a previous turn errored mid-stream).
 */

import type Anthropic from '@anthropic-ai/sdk';

export interface StoredAtlasMessage {
  role: string;
  content: unknown;
}

function extractTextBlocks(content: unknown): Anthropic.TextBlockParam[] {
  if (typeof content === 'string') {
    const trimmed = content.trim();
    return trimmed ? [{ type: 'text', text: content }] : [];
  }
  if (!Array.isArray(content)) return [];
  const blocks: Anthropic.TextBlockParam[] = [];
  for (const item of content) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    if (b.type === 'text' && typeof b.text === 'string' && b.text.trim().length > 0) {
      blocks.push({ type: 'text', text: b.text });
    }
  }
  return blocks;
}

export function buildAnthropicHistory(
  rows: StoredAtlasMessage[],
): Anthropic.MessageParam[] {
  const normalized: Array<{ role: 'user' | 'assistant'; content: Anthropic.TextBlockParam[] }> = [];

  for (const row of rows) {
    const role: 'user' | 'assistant' = row.role === 'user' ? 'user' : 'assistant';
    const blocks = extractTextBlocks(row.content);
    if (blocks.length === 0) continue;

    // First message sent to Anthropic must be a user message
    if (normalized.length === 0 && role !== 'user') continue;

    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === role) {
      prev.content.push(...blocks);
    } else {
      normalized.push({ role, content: blocks });
    }
  }

  return normalized;
}
