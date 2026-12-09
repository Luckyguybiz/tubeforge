import { permanentRedirect } from 'next/navigation';
import { helpPath } from '../help-copy';

/** The help center lives under a language; the bare address opens the English one. */
export default function HelpRedirect() {
  permanentRedirect(helpPath('en'));
}
