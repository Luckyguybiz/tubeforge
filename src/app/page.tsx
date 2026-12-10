import { Suspense } from 'react';
import type { Metadata } from 'next';
import { PublishingHome } from '@/components/landing/PublishingHome';
import { ClientCookieConsent, ReferralCapture } from '@/components/landing';

const title = 'Auto Post Scheduler by TubeForge';
const description = 'TubeForge makes Auto Post Scheduler: schedule your own videos and publish them to your YouTube channel and other networks you connect. See which Google data we use and why.';

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: 'https://tubeforge.co' },
  openGraph: { title, description, images: ['/autopost/og.png'] },
  twitter: { card: 'summary_large_image', title, images: ['/autopost/og.png'] },
};
export default function Home() {
  return <><PublishingHome /><Suspense fallback={null}><ReferralCapture /></Suspense><ClientCookieConsent /></>;
}
