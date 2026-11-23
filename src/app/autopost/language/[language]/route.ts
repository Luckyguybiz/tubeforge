import { NextResponse } from 'next/server';
import { languageKey, languageMaxAge } from '../../launch-language';
import { isMarketLocale, marketPath } from '../../market-locales';

export async function GET(request: Request, { params }: { params: Promise<{ language: string }> }) {
  const { language } = await params;
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!isMarketLocale(language)) return new NextResponse(null, { status: 404, headers });
  const response = new NextResponse(null, { status: 303, headers: { ...headers, Location: marketPath(language) } });
  const speculative = [request.headers.get('sec-purpose'), request.headers.get('purpose')].some(value => value?.toLowerCase().includes('prefetch'));
  if (!speculative) response.cookies.set(languageKey, language, { path: '/autopost', sameSite: 'lax', secure: true, maxAge: languageMaxAge });
  return response;
}
