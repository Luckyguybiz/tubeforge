import { NextResponse } from 'next/server';
import { socialPlatform } from '@/lib/autopost/social/config';
import { completeSocialConnection } from '@/lib/autopost/social/connect';

export const dynamic = 'force-dynamic';
export async function GET(req: Request, ctx: { params: Promise<{ platform: string }> }) {
  const { platform } = await ctx.params;
  if (!socialPlatform(platform)) return new NextResponse('Unknown network', { status: 404 });
  return completeSocialConnection(req, platform);
}
