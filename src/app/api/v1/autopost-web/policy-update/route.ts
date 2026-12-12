import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { clientIp, ok, readBody } from '@/lib/autopost/http';
import { acceptPolicyUpdate, policyUpdateNeeded, POLICY_UPDATE_VERSION } from '@/lib/autopost/policy-update';

export const dynamic = 'force-dynamic';

const Input = z.object({ version: z.literal(POLICY_UPDATE_VERSION) }).strict();

/** Whether this person still has to accept the privacy policy of 10 December 2026. */
export async function GET(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  return ok({ needed: await policyUpdateNeeded(user.userId), version: POLICY_UPDATE_VERSION });
}

export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const body = await readBody(req, Input);
  if (!body.ok) return body.response;
  await acceptPolicyUpdate(user.userId, clientIp(req), req.headers.get('user-agent'));
  return ok({ accepted: true, version: POLICY_UPDATE_VERSION });
}
