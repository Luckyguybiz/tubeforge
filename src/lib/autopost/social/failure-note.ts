import { ZodError } from 'zod';

/**
 * A log-safe reason for a failed provider connection: which step and status, never tokens, codes or URLs with secrets.
 * Provider helpers put only a fixed text, the API path and the HTTP status into their messages.
 */
export function failureNote(error: unknown): string {
  if (error instanceof ZodError) return 'unexpected response: ' + error.issues.slice(0, 4).map(i => (i.path.join('.') || 'root') + ' ' + i.code).join(', ');
  // System network errors name the host (for Bluesky, a host the person chose): keep only the error code.
  const code = (error as { code?: unknown } | null)?.code;
  if (error instanceof Error && typeof code === 'string' && /^E[A-Z_]{2,30}$/.test(code)) return 'network ' + code;
  const message = error instanceof Error ? error.message : String(error);
  // Whole URLs go: a Discord webhook URL is a credential and a VK upload address carries a signature.
  return message.replace(/(https?:\/\/|discord(app)?\.com\/api)[^\s"'<>]*/gi, '[url]')
    .replace(/[A-Za-z0-9_\-.]{40,}/g, '[redacted]').slice(0, 160);
}
