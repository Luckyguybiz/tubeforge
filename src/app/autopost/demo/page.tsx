import { DemoPage, demoMetadata } from './DemoPage';

export const metadata = demoMetadata('en');
export default function Page() { return <DemoPage locale="en"/>; }
