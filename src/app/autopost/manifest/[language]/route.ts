import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { demoCopy } from '../../demo/copy';
import { isMarketLocale, isStudioLanguage, marketDemoPath, marketLang, marketLocales, productDescriptor, productName } from '../../market-locales';

const channelsLabel = { en:'Channels', ru:'Каналы', es:'Canales', 'pt-br':'Canais', de:'Kanäle', fr:'Chaînes', kk:'Арналар' } as const;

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
    shortcuts: [
      { name: channelsLabel[language], url: '/autopost/studio?view=channels' + (isStudioLanguage(language) ? '&lang=' + language : '') },
      { name: demoCopy[language].title, url: marketDemoPath(language) },
    ],
    screenshots: base.screenshots.map((shot: { src: string }) => ({
      ...shot, src: shot.src.replace('/en-', '/' + language + '-'), label: demoCopy[language].week,
    })),
  }, { headers: { 'Content-Type': 'application/manifest+json' } });
}
