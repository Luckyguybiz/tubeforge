/**
 * Which build of the app sent the request. The Google Play build sends
 * X-Autopost-Distribution: play. Google Play Payments policy does not allow
 * that build to lead people to website checkout or to the Stripe portal, so
 * every route that makes such a link refuses it, and the billing state
 * reports webCheckout: false. Requests without the header are unchanged.
 */
import { fail } from '../http';

export const DISTRIBUTION_HEADER = 'x-autopost-distribution';

export function isPlayDistribution(req: Request) {
  return req.headers.get(DISTRIBUTION_HEADER)?.trim().toLowerCase() === 'play';
}

/** 403 checkout_unavailable for the Google Play build. */
export function playCheckoutRefusal() {
  return fail(403, 'checkout_unavailable', 'In the Google Play app, plans are bought through Google Play.');
}
