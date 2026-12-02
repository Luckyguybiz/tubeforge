/**
 * GET  /api/v1/mobile/posts?from&to&channelId&status=a,b&limit
 *      Videos of the signed-in person. from/to filter by the publish time
 *      (scheduled or actual), both inclusive; videos without a time (stock)
 *      are left out when a range is given.
 * POST /api/v1/mobile/posts  { channelId, title, description?, fileId, publishAt, visibility }
 *      Creates a video from a file sent to /uploads. publishAt = "auto" puts
 *      it into the nearest free slot (or the stock if there is none).
 *      Idempotent per fileId and channel: a repeated call returns the same
 *      video, the same file for another channel is a new post. Several
 *      channels at once: POST /api/v1/mobile/posts/batch.
 */
import { NextResponse } from 'next/server';
import type { Prisma, UploadJobStatus } from '@prisma/client';
import { db } from '@/server/db';
import { ok, requireUser } from '@/lib/autopost/http';
import { createVideoRequest } from '@/lib/autopost/post-request';
import { presentPost, statusOf, type MobilePostStatus } from '@/lib/autopost/present';
import { maintain, mobileV1Platforms } from '@/lib/autopost/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STATUSES: MobilePostStatus[] = ['ready', 'scheduled', 'uploading', 'processing', 'published', 'failed', 'cancelled'];
const DB_STATUS: Record<MobilePostStatus, UploadJobStatus> = {
  ready: 'QUEUED',
  scheduled: 'QUEUED',
  uploading: 'UPLOADING',
  processing: 'UPLOADING',
  published: 'COMPLETED',
  failed: 'FAILED',
  cancelled: 'CANCELLED',
};

function date(v: string | null): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function GET(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  await maintain(auth.userId);

  const q = new URL(req.url).searchParams;
  const from = date(q.get('from'));
  const to = date(q.get('to'));
  const channelId = q.get('channelId');
  const wanted = (q.get('status') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is MobilePostStatus => (STATUSES as string[]).includes(s));
  const limit = Math.max(1, Math.min(500, Number(q.get('limit') ?? '300') || 300));

  const where: Prisma.UploadJobWhereInput = { userId: auth.userId, targetPlatform: { in: mobileV1Platforms } };
  if (channelId) where.channelId = channelId;
  if (wanted.length) where.status = { in: [...new Set(wanted.map((s) => DB_STATUS[s]))] };
  if (from || to) {
    const range = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };
    where.OR = [{ scheduledAt: range }, { scheduledAt: null, completedAt: range, status: 'COMPLETED' }];
  }

  const jobs = await db.uploadJob.findMany({
    where,
    orderBy: [{ scheduledAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
    take: limit,
  });
  const posts = jobs.filter((j) => !wanted.length || wanted.includes(statusOf(j))).map(presentPost);
  return ok({ posts });
}

export async function POST(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  return createVideoRequest(req, auth.userId, auth.apiKeyId);
}
