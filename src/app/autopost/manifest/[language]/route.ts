import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isMarketLocale, marketLang, marketLocales, productDescriptor, productName } from '../../market-locales';

export const dynamic = 'force-static';
export const dynamicParams = false;
export const generateStaticParams = () => marketLocales.map(language => ({ language }));

export async function GET(_request: Request, { params }: { params: Promise<{ language: string }> }) {
  const { language } = await params;
  if (!isMarketLocale(language)) return new Response(null, { status: 404 });
  const base = JSON.parse(await readFile(join(process.cwd(), 'public/autopost/app.webmanifest'), 'utf8'));
  return Response.json({
    ...base, name: productName(language), short_name: productName(language), lang: marketLang(language),
    description: productDescriptor[language], start_url: '/autopost/open?lang=' + language,
  }, { headers: { 'Content-Type': 'application/manifest+json' } });
}
