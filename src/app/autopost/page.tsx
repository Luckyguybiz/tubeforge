import { LandingPage } from './LandingPage';
import { landingMetadata } from './landing-content';

export const metadata = landingMetadata('en');

export default function Page() {
  return <LandingPage locale="en" />;
}
