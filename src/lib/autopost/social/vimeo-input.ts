// Shared by the studio composer and the server, so it stays free of server-only imports.
export type VimeoPrivacy = 'anybody' | 'unlisted' | 'nobody';
export const vimeoPrivacies = ['anybody', 'unlisted', 'nobody'] as const;
export const VIMEO_TITLE_MAX = 128;
export const VIMEO_DESCRIPTION_MAX = 5000;

const formats: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4' };
export const vimeoFileAccept = Object.keys(formats).map(ext => '.' + ext).join(',');
export function vimeoMediaType(extension: string): string | undefined {
  const ext = extension.toLowerCase();
  return Object.hasOwn(formats, ext) ? formats[ext] : undefined;
}

/** Only https addresses on vimeo.com or its subdomains are trusted for uploads and links. */
export function isVimeoUrl(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password && !url.port
      && (host === 'vimeo.com' || host.endsWith('.vimeo.com'));
  } catch {
    return false;
  }
}
