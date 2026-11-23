export function editorMediaUrl(value: string | null): URL | null {
  if (!value) return null;
  let url: URL;
  try {
    url =
      value.startsWith('/') && !value.startsWith('//')
        ? new URL(value, 'https://tubeforge.co')
        : new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash)
    return null;
  const own =
    url.hostname === 'tubeforge.co' &&
    /^\/(?:uploads|demo)\/[a-zA-Z0-9/_-]+\.(mp4|mov|webm)$/i.test(url.pathname);
  const vendor = ['fal.media', 'replicate.delivery'].some(
    (h) => url.hostname === h || url.hostname.endsWith('.' + h),
  );
  return own || (vendor && /\.(mp4|mov|webm)$/i.test(url.pathname)) ? url : null;
}
