export function allowsPaidPartnership(privacy: string): boolean {
  return privacy === 'PUBLIC_TO_EVERYONE' || privacy === 'MUTUAL_FOLLOW_FRIENDS';
}
