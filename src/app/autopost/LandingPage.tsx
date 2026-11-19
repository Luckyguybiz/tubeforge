import { AutopostLanding } from './AutopostLanding';
import { landingMessages, landingSchema } from './landing-content';
import type { MarketLocale } from './market-locales';

export async function LandingPage({ locale }: { locale: MarketLocale }) {
  const messages = await landingMessages(locale);
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(landingSchema(locale)).replace(/</g, '\\u003c') }} />
    <AutopostLanding page={{ locale, messages }} />
  </>;
}
