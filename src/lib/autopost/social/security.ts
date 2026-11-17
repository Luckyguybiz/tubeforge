import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

function key(secret: string): Buffer {
  if (secret.length < 32) throw new Error('AUTH_SECRET must contain at least 32 characters');
  return Buffer.from(hkdfSync('sha256', secret, 'tubeforge-autopost', 'social-tokens-v1', 32));
}

/** Account context is authenticated together with the ciphertext. */
export function sealToken(value: string, context: string, secret = process.env.AUTH_SECRET ?? ''): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(secret), iv);
  cipher.setAAD(Buffer.from(context));
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `soc1.${Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url')}`;
}

export function openToken(value: string, context: string, secret = process.env.AUTH_SECRET ?? ''): string {
  if (!value.startsWith('soc1.')) throw new Error('Unknown social token format');
  const bytes = Buffer.from(value.slice(5), 'base64url');
  if (bytes.length < 29) throw new Error('Invalid encrypted social token');
  const decipher = createDecipheriv('aes-256-gcm', key(secret), bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
}

export function allowedReturn(raw: string): boolean {
  return raw === 'autopost://channels' || raw === 'https://tubeforge.co/autopost';
}
