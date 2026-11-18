import type { Metadata } from 'next';
import { SupportDesk } from './SupportDesk';

export const metadata: Metadata = {
  title: 'Auto Post Scheduler Support',
  description: 'Get help signing in, connecting a YouTube channel or scheduling an upload.',
  alternates: { canonical: '/support', languages: {} },
};

export default function AutopostSupportPage() {
  return <SupportDesk />;
}
