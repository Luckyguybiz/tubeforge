import type { Metadata } from 'next';
import { AutopostLanding } from './AutopostLanding';

export const metadata: Metadata = {
  title: 'Auto Post Scheduler',
  description: 'Plan your YouTube videos, manage your publishing schedule and track every upload. Auto Post Scheduler by TubeForge.',
  twitter: {
    card: 'summary_large_image',
    title: 'Auto Post Scheduler',
    description: 'Schedule and track your YouTube uploads with TubeForge.',
    images: ['/autopost/og.png'],
  },
  alternates: { canonical: 'https://tubeforge.co/autopost' },
  openGraph: {
    title: 'Auto Post Scheduler',
    description: 'Your videos. A week ahead.',
    url: 'https://tubeforge.co/autopost',
    images: [{ url: '/autopost/og.png', width: 1200, height: 630 }],
  },
};

export default function Page() {
  return <AutopostLanding />;
}
