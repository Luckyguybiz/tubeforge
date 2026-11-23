import { LandingPage } from './LandingPage';
import { landingMetadata } from './landing-content';

export async function generateMetadata() {
  return landingMetadata('en');
}

export default function Page() {
  return <LandingPage locale="en" />;
}
