import { Suspense } from 'react';
import type { Metadata } from 'next';
import { PublishingHome } from '@/components/landing/PublishingHome';
import { ClientCookieConsent, ReferralCapture } from '@/components/landing';

export const metadata: Metadata = {
  title: 'TubeForge | Video publishing workspace',
  description: 'Organize your publishing schedule, open your creator workspace, and prepare videos for publication.',
  alternates: { canonical: 'https://tubeforge.co' },
  openGraph: { title: 'TubeForge | Video publishing workspace', description: 'Plan your next release with Auto Post Scheduler.', images: ['/autopost/og.png'] },
  twitter: { card: 'summary_large_image', title: 'TubeForge | Video publishing workspace', images: ['/autopost/og.png'] },
};
export default function Home() {
  return <><PublishingHome /><Suspense fallback={null}><ReferralCapture /></Suspense><ClientCookieConsent /></>;
}
