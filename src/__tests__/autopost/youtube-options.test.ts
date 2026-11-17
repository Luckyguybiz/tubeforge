// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { youtubeUploadStatus } from '@/lib/autopost/youtube-options';
describe('YouTube upload choices', () => {
  it.each([true, false])('sends the explicit child-directed choice %s', madeForKids => {
    expect(youtubeUploadStatus({ visibility: 'public', scheduledAt: null, fromApp: true, madeForKids })).toEqual({ privacyStatus: 'public', selfDeclaredMadeForKids: madeForKids });
  });
  it('keeps external scheduled uploads private until the YouTube publish time', () => {
    expect(youtubeUploadStatus({ visibility: 'public', scheduledAt: new Date('2027-01-01T12:00:00Z'), fromApp: false })).toEqual({ privacyStatus: 'private', publishAt: '2027-01-01T12:00:00.000Z' });
  });
  it('does not send an elapsed app slot back to YouTube as publishAt', () => {
    expect(youtubeUploadStatus({ visibility: 'unlisted', scheduledAt: new Date('2020-01-01T00:00:00Z'), fromApp: true })).toEqual({ privacyStatus: 'unlisted' });
  });
});
