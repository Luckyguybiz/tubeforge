/**
 * AI generations counted in the current calendar month (UTC).
 * The stored counter is reset only on the next generation of a new month (routers/ai.ts),
 * so until then it still holds an earlier month and must not be shown against this month's limit.
 */
export function aiUsageThisMonth(aiUsage: number, aiResetAt: Date | string | null, now = new Date()): number {
  const resetAt = new Date(aiResetAt ?? 0);
  return resetAt.getUTCFullYear() === now.getUTCFullYear() && resetAt.getUTCMonth() === now.getUTCMonth() ? aiUsage : 0;
}
