/** Instagram, TikTok and Facebook Reels captions. */
export const SOCIAL_CAPTION_LIMIT = 2200;
/** Threads counts characters, not UTF-16 units. */
export const THREADS_TEXT_LIMIT = 500;
export const LINKEDIN_COMMENTARY_LIMIT = 3000;
export const PINTEREST_TITLE_LIMIT = 100;
export const PINTEREST_DESCRIPTION_LIMIT = 500;

export function socialCaption(title: string, description?: string | null): string {
  return [title.trim(), description?.trim()].filter(Boolean).join('\n\n');
}

export const characters = (text: string) => Array.from(text).length;
