/** Instagram, TikTok and Facebook Reels captions. */
export const SOCIAL_CAPTION_LIMIT = 2200;
/** Threads counts characters, not UTF-16 units. */
export const THREADS_TEXT_LIMIT = 500;
export const LINKEDIN_COMMENTARY_LIMIT = 3000;
export const PINTEREST_TITLE_LIMIT = 100;
export const PINTEREST_DESCRIPTION_LIMIT = 500;
/** Bluesky post text: 300 graphemes and 3000 UTF-8 bytes (app.bsky.feed.post). */
export const BLUESKY_TEXT_LIMIT = 300;
export const BLUESKY_TEXT_BYTES = 3000;

export function socialCaption(title: string, description?: string | null): string {
  return [title.trim(), description?.trim()].filter(Boolean).join('\n\n');
}

export const characters = (text: string) => Array.from(text).length;

/** User-perceived characters: an emoji with modifiers or a flag counts once, as Bluesky counts them. */
export function graphemes(text: string): number {
  return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)).length;
}

export function blueskyTextProblem(text: string): boolean {
  return graphemes(text) > BLUESKY_TEXT_LIMIT || new TextEncoder().encode(text).length > BLUESKY_TEXT_BYTES;
}
