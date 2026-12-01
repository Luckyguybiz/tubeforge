/** Stripe webhook for Auto Post plans (its own endpoint and signing secret). */
import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { createLogger } from '@/lib/logger';
import { handleStripeEvent, stripeClient } from '@/lib/autopost/billing/stripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const log = createLogger('autopost-billing');

export async function POST(req: Request) {
  const secret = process.env.AUTOPOST_STRIPE_WEBHOOK_SECRET;
  const signature = req.headers.get('stripe-signature');
  if (!secret || !signature) return NextResponse.json({ error: 'not_configured' }, { status: 400 });
  const body = await req.text();
  if (body.length > 1_000_000) return NextResponse.json({ error: 'too_large' }, { status: 413 });
  const stripe = stripeClient();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret);
  } catch {
    return NextResponse.json({ error: 'bad_signature' }, { status: 400 });
  }
  try {
    await handleStripeEvent(event, stripe);
  } catch (error) {
    log.error('Auto Post Stripe event failed', { type: event.type, error: String(error).slice(0, 200) });
    return NextResponse.json({ error: 'retry' }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
