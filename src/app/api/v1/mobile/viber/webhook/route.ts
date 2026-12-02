/**
 * POST /api/v1/mobile/viber/webhook: the webhook our Viber channels point to. Viber refuses channel posts until a
 * webhook is set and checks it with one callback that must answer HTTP 200
 * (https://developers.viber.com/docs/tools/channels-post-api/). Posts made through the API send no callbacks, and
 * nothing Viber sends here is read or stored.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function POST() {
  return new Response(null, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
