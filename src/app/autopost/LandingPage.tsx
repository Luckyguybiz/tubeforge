import { hasAndroidDownload } from './android-download-server';
import { AutopostLanding } from './AutopostLanding';
import { landingMessages, landingSchema } from './landing-content';
import type { MarketLocale } from './market-locales';

export async function LandingPage({ locale }: { locale: MarketLocale }) {
  const androidDownload = await hasAndroidDownload();
  const messages = await landingMessages(locale, androidDownload);
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(landingSchema(locale, androidDownload)).replace(/</g, '\\u003c') }} />
    <AutopostLanding androidDownload={androidDownload} page={{ locale, messages }} />
  </>;
}
