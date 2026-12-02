/**
 * POST /api/v1/mobile/posts/batch
 *      { fileId, posts: [{ channelId, title?, description?, publishAt?, visibility?, madeForKids?, tikTokOptions? }] }
 *      One uploaded file to up to 30 channels. Each post is created like POST /api/v1/mobile/posts (publishAt
 *      defaults to "auto", visibility to "public") in its own transaction, so some may succeed while others fail.
 *      207 { results: [{ channelId, post } | { channelId, error: { code, message, ...extra } }] }, in the order sent.
 *      Idempotent per fileId and channel: a repeated call returns the posts already created.
 *      With plan limits on, one call returns at most the plan `batch` number of posts (replays of an earlier
 *      try count too); the rest get error plan_limit with limit 'batch'.
 */
import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/autopost/http';
import { createVideoBatchRequest } from '@/lib/autopost/post-request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  return createVideoBatchRequest(req, auth.userId, auth.apiKeyId);
}
