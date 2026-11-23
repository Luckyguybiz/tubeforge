const formats: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4' };
export const pinterestFileAccept = Object.keys(formats).map(ext => '.' + ext).join(',');

export function pinterestMediaType(extension: string): string | undefined {
  const ext = extension.toLowerCase();
  return Object.hasOwn(formats, ext) ? formats[ext] : undefined;
}

export function validPinLink(link: string) {
  if (!/^https?:\/\//i.test(link) || link.length > 2048) return false;
  try {
    const url = new URL(link);
    return Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}
