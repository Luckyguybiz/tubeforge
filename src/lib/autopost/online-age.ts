// TubeForge self-declaration for online publishing. Demo mode has no age gate.
// Sources and the review date are recorded in docs/PUBLIC-LAUNCH.md.
const regionalMinimum: Record<string, number> = {
  AL:16, AD:16, AW:16, AU:16, AT:14, BM:14, BQ:16, BG:16, 'CA-QC':14, CL:14, CO:14,
  HR:16, CW:16, CY:14, CZ:15, DK:15, EG:15, FR:15, DE:16, GR:15, HU:16, ID:16,
  IE:16, IT:14, KR:14, LT:14, LU:16, MY:16, MC:15, NL:16, MK:14, PE:14, PL:16,
  RO:16, SM:16, RS:15, SX:16, SK:16, SI:16, ES:14, VE:14, VN:16,
};
export const ageRegions = [...Object.keys(regionalMinimum), 'OTHER'];
export type OnlineAgeAnswer = { band: number; region?: string };
export type AgeStatus = 'invalid' | 'region' | 'blocked' | 'allowed';
export function ageStatus(answer: OnlineAgeAnswer): AgeStatus {
  if (!Number.isInteger(answer.band) || answer.band < 0 || answer.band > 16) return 'invalid';
  if (answer.band < 13) return 'blocked';
  if (answer.band === 16) return 'allowed';
  if (!answer.region || !ageRegions.includes(answer.region)) return 'region';
  return answer.band >= (regionalMinimum[answer.region] ?? 13) ? 'allowed' : 'blocked';
}
export function ageAnswer(input: string, region: string): OnlineAgeAnswer {
  const age = /^\d{1,3}$/.test(input.trim()) ? Number(input.trim()) : -1;
  if (age < 0 || age > 120) return { band: -1 };
  return age >= 16 ? { band: 16 } : { band: age, region };
}
