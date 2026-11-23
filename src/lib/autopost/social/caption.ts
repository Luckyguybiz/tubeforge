export const SOCIAL_CAPTION_LIMIT = 2200;

export function socialCaption(title: string, description?: string | null): string {
  return [title.trim(), description?.trim()].filter(Boolean).join('\n\n');
}
