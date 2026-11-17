export function youtubeUploadStatus(input: { visibility: string; scheduledAt: Date | null; fromApp: boolean; madeForKids?: boolean }): Record<string, string | boolean> {
  const status: Record<string, string | boolean> = { privacyStatus: input.visibility };
  if (!input.fromApp && input.scheduledAt) {
    status.privacyStatus = 'private';
    status.publishAt = input.scheduledAt.toISOString();
  }
  if (typeof input.madeForKids === 'boolean') status.selfDeclaredMadeForKids = input.madeForKids;
  return status;
}
