import type { Metadata } from 'next';
import { AutopostLanding } from './AutopostLanding';

export const metadata: Metadata = {
  title: 'Auto Post Scheduler',
  description: 'Plan your YouTube videos, manage your publishing schedule and track every upload. Auto Post Scheduler by TubeForge.',
  alternates: { canonical: 'https://tubeforge.co/autopost' },
  openGraph: {
    title: 'Auto Post Scheduler',
    description: 'Your videos. A week ahead.',
    url: 'https://tubeforge.co/autopost',
    images: [{ url: '/autopost/icon.png', width: 1024, height: 1024 }],
  },
};

export default function Page() {
  return <AutopostLanding />;
}
