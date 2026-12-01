import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TelegramConnect } from './TelegramConnect';

export const metadata: Metadata = {
  title: { absolute: 'Telegram · Auto Post Scheduler' },
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function TelegramConnectPage() {
  return <Suspense fallback={null}><TelegramConnect /></Suspense>;
}
