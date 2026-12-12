/**
 * First path segments of the pages behind the login: every folder of src/app/(app) plus the profile, share and
 * component pages outside it. The middleware sends a guest to the login page only for these; any other unknown
 * address answers 404. A test keeps this list equal to the (app) folders.
 */
export const SIGNED_IN_SECTIONS: readonly string[] = [
  'admin', 'ai-thumbnails', 'billing', 'brand', 'dashboard', 'editor', 'keywords', 'media', 'metadata',
  'onboarding', 'preview', 'publish', 'referral', 'settings', 'team', 'thumbnails', 'tools', 'welcome',
  'profile', 'share', 'dev',
];

export function isSignedInPage(pathname: string): boolean {
  const section = pathname.split('/')[1] ?? '';
  return SIGNED_IN_SECTIONS.includes(section);
}
