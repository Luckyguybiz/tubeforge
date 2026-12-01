/**
 * VK ID sign-in (OAuth 2.1, authorization code with PKCE), see
 * https://id.vk.com/about/business/go/docs/ru/vkid/latest/vk-id/connection/api-description
 * The code comes back with a device_id that every later token request must repeat. Access tokens live one hour;
 * a refresh returns a new pair and invalidates the old one, so renewal runs under a row lock.
 */
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { SocialApiError } from './api';
import type { SocialIdentity } from './oauth-api';

type Client = { clientId: string; serviceToken: string | null };

export const VK_ID = 'https://id.vk.ru/';
export const VK_CALLBACK = 'https://tubeforge.co/api/v1/auth/vk/callback';
/**
 * vkid.personal_info names the channel; video lets video.save upload to the person's profile. video is an extended
 * access that VK grants to an app on request (devsupport@corp.vk.com), so a grant without it is refused at connect.
 */
export const VK_SCOPES = ['vkid.personal_info', 'video'];

/** A definite answer from VK ID. The message holds only the step, the HTTP status and the OAuth error identifier. */
export class VkIdError extends Error {
  readonly error: string | null;
  constructor(readonly status: number, error: unknown, readonly step: string) {
    const code = typeof error === 'string' && /^[a-z_]{1,40}$/.test(error) ? error : null;
    super(`VK ID ${step} returned HTTP ${status}${code ? ` (${code})` : ''}`);
    this.name = 'VkIdError';
    this.error = code;
  }
}

/** RFC 7636 S256: the verifier stays on our server (sealed in the connection state), the challenge goes to VK ID. */
export function vkPkce() {
  const verifier = randomBytes(48).toString('base64url');
  return { verifier, challenge: vkChallenge(verifier) };
}
export function vkChallenge(verifier: string) {
  return createHash('sha256').update(verifier, 'ascii').digest('base64url');
}
export const VK_VERIFIER = /^[A-Za-z0-9_-]{43,128}$/;

export function vkAuthorizationUrl(clientId: string, state: string, challenge: string) {
  if (!clientId || !/^[A-Za-z0-9_-]{32,}$/.test(state) || !challenge) throw new Error('Missing VK connection context');
  const url = new URL(VK_ID + 'authorize');
  url.search = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: VK_CALLBACK, state,
    code_challenge: challenge, code_challenge_method: 'S256', scope: VK_SCOPES.join(' ') }).toString();
  return url.toString();
}

const Token = z.object({
  access_token: z.string().min(1), refresh_token: z.string().min(1).optional(), expires_in: z.number().positive(),
  user_id: z.union([z.number().int().positive(), z.string().regex(/^[1-9]\d{0,19}$/)]),
  state: z.string().optional(), scope: z.string().optional(), token_type: z.string().regex(/^bearer$/i).optional(),
});

async function idRequest(path: string, params: Record<string, string>) {
  const response = await fetch(VK_ID + path, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params),
  });
  const body = await response.json().catch(() => null) as Record<string, unknown> | null;
  // VK ID reports refusals as { error, error_description }; only the identifier is kept.
  if (!response.ok || !body || typeof body !== 'object' || 'error' in body) throw new VkIdError(response.status, body?.error, '/' + path);
  return body;
}

async function tokenRequest(client: Client, params: Record<string, string>) {
  const state = params.state;
  const token = Token.parse(await idRequest('oauth2/auth', {
    ...params, client_id: client.clientId, ...(client.serviceToken ? { service_token: client.serviceToken } : {}),
  }));
  // The answer must belong to this request.
  if (token.state !== undefined && token.state !== state) throw new Error('VK ID answered another request');
  // An answer without scope keeps the requested list; video.save still refuses a grant without video (error 7 or 15).
  const scope = token.scope ?? VK_SCOPES.join(' ');
  // Uploading needs video; without a refresh token the channel would stop within the hour.
  if (!scope.split(/[ ,]+/).includes('video') || !token.refresh_token) throw new SocialApiError('auth', false, false, 'scope_missing');
  return { accessToken: token.access_token, refreshToken: token.refresh_token, scope, userId: String(token.user_id),
    expiresAt: Math.floor(Date.now() / 1000) + Math.floor(token.expires_in) };
}

const UserInfo = z.object({ user: z.object({
  user_id: z.union([z.number().int().positive(), z.string().regex(/^[1-9]\d{0,19}$/)]),
  first_name: z.string().max(200).optional(), last_name: z.string().max(200).optional(), avatar: z.string().max(2000).optional(),
}) });

export async function vkUserInfo(clientId: string, accessToken: string) {
  const { user } = UserInfo.parse(await idRequest('oauth2/user_info', { client_id: clientId, access_token: accessToken }));
  const title = [user.first_name, user.last_name].map(part => part?.trim()).filter(Boolean).join(' ').slice(0, 100) || 'VK';
  const avatar = user.avatar && /^https:\/\/[^/\s]+\.(userapi\.com|vk\.com|vk\.ru|vkuserphoto\.ru)\//.test(user.avatar) ? user.avatar : null;
  return { userId: String(user.user_id), title, thumbnail: avatar };
}

/** Exchanges the code (with the verifier and the device_id VK ID returned), then names the channel after the person. */
export async function exchangeVkCode(client: Client, input: { code: string; verifier: string; deviceId: string; state: string })
  : Promise<SocialIdentity & { deviceId: string }> {
  if (!client.clientId || !input.code || !VK_VERIFIER.test(input.verifier) || !vkDeviceId(input.deviceId)) {
    throw new Error('Incomplete VK authorization');
  }
  const token = await tokenRequest(client, { grant_type: 'authorization_code', code: input.code, code_verifier: input.verifier,
    redirect_uri: VK_CALLBACK, device_id: input.deviceId, state: input.state });
  const user = await vkUserInfo(client.clientId, token.accessToken);
  if (user.userId !== token.userId) throw new Error('VK ID answered for another account');
  return { remoteId: token.userId, title: user.title, thumbnail: user.thumbnail, accessToken: token.accessToken,
    refreshToken: token.refreshToken, expiresAt: token.expiresAt, scope: token.scope, deviceId: input.deviceId };
}

/** The refresh answer carries a new refresh token; the previous pair stops working. */
export async function refreshVkToken(client: Client, refreshToken: string, deviceId: string) {
  if (!client.clientId || !refreshToken || !vkDeviceId(deviceId)) throw new Error('Incomplete VK renewal');
  return tokenRequest(client, { grant_type: 'refresh_token', refresh_token: refreshToken, device_id: deviceId,
    state: randomBytes(24).toString('base64url') });
}

/** Withdraws the permissions the person gave the app; true when VK ID confirms it. */
export async function revokeVkToken(clientId: string, accessToken: string) {
  const body = await idRequest('oauth2/revoke', { client_id: clientId, access_token: accessToken });
  return body.response === 1;
}

export function vkDeviceId(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_.:-]{1,200}$/.test(value);
}
