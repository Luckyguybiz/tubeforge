import { accountIsEligible, ageGateEnabled, browserReceipt } from './eligibility-server';
import { auth } from '@/server/auth';
import { fail } from './http';
import { russiaGate } from '@/lib/ru-data/gate';

export async function requireBrowserUser(req: Request) {
  if (req.method !== 'GET') {
    const appOrigin = new URL(process.env.NEXT_PUBLIC_APP_URL ?? 'https://tubeforge.co').origin;
    const origin = req.headers.get('origin');
    const devOrigin = process.env.NODE_ENV !== 'production' ? new URL(req.url).origin : null;
    if (!origin || (origin !== appOrigin && origin !== devOrigin)) {
      return fail(403, 'invalid_origin', 'Open Auto Post on the TubeForge website');
    }
  }
  const session = await auth();
  if (!session?.user?.id) return fail(401, 'unauthorized', 'Sign in again to continue');
  if (ageGateEnabled() && !browserReceipt(req) && !(await accountIsEligible(session.user.id))) return fail(403, 'age_confirmation_required', 'Confirm online access on the TubeForge website');
  const russia = await russiaGate(session.user.id, req);
  if (russia) return russia;
  return { userId: session.user.id };
}
