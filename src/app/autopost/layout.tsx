import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  applicationName: 'Auto Post Scheduler',
  manifest: '/autopost/app.webmanifest',
  appleWebApp: { capable: true, title: 'Auto Post', statusBarStyle: 'default' },
  icons: {
    icon: '/autopost/app-192.png',
    shortcut: '/autopost/app-192.png',
    apple: { url: '/autopost/apple-touch.png', sizes: '180x180' },
  },
};

export const viewport: Viewport = { themeColor: '#f7f8fc' };

export default function AutopostLayout({ children }: { children: ReactNode }) {
  return children;
}
