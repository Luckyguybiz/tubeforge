export function youtubeUploadStatus(input: { visibility: string; scheduledAt: Date | null; fromApp: boolean; madeForKids?: boolean }): Record<string, string | boolean> {
  const status: Record<string, string | boolean> = { privacyStatus: input.visibility };
  if (!input.fromApp && input.scheduledAt) {
    status.privacyStatus = 'private';
    status.publishAt = input.scheduledAt.toISOString();
  }
  if (typeof input.madeForKids === 'boolean') status.selfDeclaredMadeForKids = input.madeForKids;
  return status;
}

/**
 * The person's "made for kids" choice of a job: Auto Post keeps it in metadata.autopost, the TubeForge /publish
 * page at the top of metadata. Undefined when the job carries no choice.
 */
export function declaredMadeForKids(job: { metadata: unknown }): boolean | undefined {
  const meta = job.metadata && typeof job.metadata === 'object' ? (job.metadata as Record<string, unknown>) : null;
  const app = meta?.autopost && typeof meta.autopost === 'object' ? (meta.autopost as Record<string, unknown>).madeForKids : undefined;
  if (typeof app === 'boolean') return app;
  return typeof meta?.madeForKids === 'boolean' ? meta.madeForKids : undefined;
}
