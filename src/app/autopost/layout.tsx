import { productName } from './market-locales';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  applicationName: productName(),
  manifest: '/autopost/app.webmanifest',
  appleWebApp: { capable: true, title: productName(), statusBarStyle: 'default' },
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
