import type { PublishPlatform } from '@/stores/useMultiPublisherStore';

type Network = PublishPlatform | 'Facebook' | 'Bluesky' | 'Threads' | 'LinkedIn' | 'Pinterest' | 'Vimeo';

/**
 * A network next to its name: the first letter of the name in our own type. We do not draw other companies' logos.
 * Their brand rules, read on 12 December 2026, accept only their own unchanged files, or ask for written permission
 * (docs/COMPLIANCE.md in the app repository). YouTube is the exception: its API branding rules want the YouTube icon
 * next to YouTube data, and its colours may not be changed, so `color` does not apply to it.
 */
export function SocialPlatformIcon({ platform, color = 'currentColor', size = 20 }: { platform: Network; color?: string; size?: number }) {
  if (platform === 'YouTube') {
    return (
      <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24">
        <path fill="#FFFFFF" d="M9 8h8v8H9z" />
        <path fill="#FF0033" d="M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.546 12 3.546 12 3.546s-7.505 0-9.377.504A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.504 9.376.504 9.376.504s7.505 0 9.377-.504a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
      </svg>
    );
  }
  return (
    <span aria-hidden="true" style={{ display: 'inline-grid', placeItems: 'center', width: size, height: size, color, fontSize: Math.round(size * 0.8), fontWeight: 600, lineHeight: 1 }}>
      {platform.slice(0, 1)}
    </span>
  );
}

/** The white Facebook circle, only for the "Continue with Facebook" button, which Meta asks to carry it. */
export function FacebookButtonMark({ size = 18 }: { size?: number }) {
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="#FFFFFF">
      <path d="M24 12.07C24 5.41 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.5c-1.5 0-1.96.93-1.96 1.89v2.26h3.32l-.53 3.5h-2.8V24C19.62 23.1 24 18.1 24 12.07" />
    </svg>
  );
}
