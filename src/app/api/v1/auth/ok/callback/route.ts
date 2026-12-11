import { NextResponse } from 'next/server';
import { completeSocialConnection } from '@/lib/autopost/social/connect';

export const dynamic = 'force-dynamic';

/**
 * OK reports a refusal in the fragment (#error=...&state=...), which never reaches the server. A callback with an empty
 * query gets this page once: it moves error and state into the query, so the usual callback can tell the app.
 */
const RELAY = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>OK · Auto Post</title></head>
<body style="font:16px/1.5 system-ui,sans-serif;margin:40px 20px;color:#111">
<p id="m">Подключение OK не завершено. Вернитесь в приложение и начните снова.<br>The OK connection did not finish. Go back to the app and start again.</p>
<script>(function(){var p=new URLSearchParams(location.hash.slice(1));var s=p.get('state'),e=p.get('error');
if(s&&e&&/^[a-f0-9]{64}$/.test(s)){location.replace(location.pathname+'?'+new URLSearchParams({state:s,error:e.slice(0,60)}).toString());}})();</script>
</body></html>`;

export function GET(req: Request) {
  const query = new URL(req.url).searchParams;
  if (!query.has('state') && !query.has('code') && !query.has('error')) {
    return new NextResponse(RELAY, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  return completeSocialConnection(req, 'ok');
}
