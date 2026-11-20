import { notFound, permanentRedirect } from 'next/navigation';
import { DemoPage, demoMetadata } from '../../demo/DemoPage';
import { isMarketLocale, marketLocales } from '../../market-locales';

type Props = { params: Promise<{ language: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => marketLocales.map(language => ({ language }));
export async function generateMetadata({ params }: Props) {
  const { language } = await params;
  if (!isMarketLocale(language)) notFound();
  return demoMetadata(language);
}
export default async function Page({ params }: Props) {
  const { language } = await params;
  if (!isMarketLocale(language)) notFound();
  if (language === 'en') permanentRedirect('/autopost/demo');
  return <DemoPage locale={language}/>;
}
