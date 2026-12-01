import { ZodError } from 'zod';

/**
 * A log-safe reason for a failed provider connection: which step and status, never tokens, codes or URLs with secrets.
 * Provider helpers put only a fixed text, the API path and the HTTP status into their messages.
 */
export function failureNote(error: unknown): string {
  if (error instanceof ZodError) return 'unexpected response: ' + error.issues.slice(0, 4).map(i => (i.path.join('.') || 'root') + ' ' + i.code).join(', ');
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/[A-Za-z0-9_\-.]{40,}/g, '[redacted]').slice(0, 160);
}
