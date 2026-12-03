import { LandingPage } from './LandingPage';
import { landingMetadata } from './landing-content';

// Networks open and close with AUTOPOST_<NETWORK>_PUBLIC after `pm2 restart --update-env`: the page is rebuilt at most
// every five minutes instead of keeping the flags it saw at build time.
export const revalidate = 300;

export async function generateMetadata() {
  return landingMetadata('en');
}

export default function Page() {
  return <LandingPage locale="en" />;
}
