/** RevenueCat webhook: App Store and Google Play subscriptions of Auto Post. */
import { NextResponse } from 'next/server';
import { createLogger } from '@/lib/logger';
import { handleRevenueCatEvent, revenueCatAuthorized, revenueCatEvent } from '@/lib/autopost/billing/revenuecat';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const log = createLogger('autopost-billing');

export async function POST(req: Request) {
  if (!revenueCatAuthorized(req.headers.get('authorization'))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const text = await req.text();
  if (text.length > 200_000) return NextResponse.json({ error: 'too_large' }, { status: 413 });
  let parsed;
  try {
    parsed = revenueCatEvent.safeParse(JSON.parse(text));
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  if (!parsed.success) return NextResponse.json({ error: 'invalid_event' }, { status: 400 });
  try {
    const result = await handleRevenueCatEvent(parsed.data.event);
    return NextResponse.json({ result });
  } catch (error) {
    log.error('RevenueCat event failed', { type: parsed.data.event.type, error: String(error).slice(0, 200) });
    return NextResponse.json({ error: 'retry' }, { status: 500 });
  }
}
