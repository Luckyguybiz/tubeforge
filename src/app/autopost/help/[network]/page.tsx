import { notFound, permanentRedirect } from 'next/navigation';
import { helpPath, isHelpNetwork } from '../../help-copy';

type Props = { params: Promise<{ network: string }> };

/** A guide address without a language opens the English guide. */
export default async function HelpGuideRedirect({ params }: Props) {
  const { network } = await params;
  if (!isHelpNetwork(network)) notFound();
  permanentRedirect(helpPath('en', network));
}
