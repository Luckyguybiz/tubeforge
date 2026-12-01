/** GET /api/v1/mobile/billing/return?status=ok: hands the person back to the app after Stripe. */
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const KNOWN = new Set(['ok', 'cancelled', 'portal']);

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get('status') ?? '';
  const status = KNOWN.has(raw) ? raw : 'cancelled';
  return NextResponse.redirect('autopost://billing?status=' + status, { status: 302, headers: { 'Cache-Control': 'no-store' } });
}
