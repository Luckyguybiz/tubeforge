import { createHash } from 'node:crypto';

export const requestAction = 'autopost.android_closed_test.invitation_requested';
export const withdrawAction = 'autopost.android_closed_test.invitation_withdrawn';

/** Binds consent to the account and address that the person saw on screen.
 * @param {string} userId
 * @param {string} email
 */
export function consentTarget(userId, email) {
  return createHash('sha256').update(userId + '\n' + email.trim().toLowerCase()).digest('hex');
}
