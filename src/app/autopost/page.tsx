import { hasAndroidDownload } from './android-download-server';
import { LandingPage } from './LandingPage';
import { landingMetadata } from './landing-content';

export async function generateMetadata() {
  return landingMetadata('en', await hasAndroidDownload());
}

export default function Page() {
  return <LandingPage locale="en" />;
}
