/**
 * Entry points of the Russia-first scheme (docs/RU-DATA.md in autopost-app): requests from Russian addresses mark the
 * account, and people from Russia get a clear "try again in a minute" when ru_data does not answer, before anything is
 * written. All of it is off without RU_DATA_URL.
 */
import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { currentRuRequest, ruRequestOf } from './context';
import { isRussianUser, markExistingUser, type MainDb } from './marks';
import { isRuDataUnavailable, ruDataEnabled, ruStore, type MarkReason } from './store';

export const RU_DATA_ERROR = 'ru_data_unavailable';

const MESSAGES: Record<string, string> = {
  en: 'We could not save your data right now. Try again in a minute.',
  ru: 'Сейчас не получилось сохранить данные. Попробуйте через минуту.',
  es: 'No pudimos guardar tus datos ahora. Inténtalo de nuevo en un minuto.',
  pt: 'Não conseguimos salvar seus dados agora. Tente de novo em um minuto.',
  de: 'Wir konnten deine Daten gerade nicht speichern. Versuch es in einer Minute noch einmal.',
  fr: 'Impossible d’enregistrer vos données pour le moment. Réessayez dans une minute.',
  kk: 'Деректерді қазір сақтау мүмкін болмады. Бір минуттан кейін қайталап көріңіз.',
};

export function ruUnavailableMessage(req: Request | null | undefined): string {
  const header = req?.headers.get('accept-language') ?? '';
  for (const part of header.split(',')) {
    const lang = part.trim().slice(0, 2).toLowerCase();
    if (MESSAGES[lang]) return MESSAGES[lang];
  }
  return MESSAGES.en;
}

export function ruUnavailableResponse(req: Request | null | undefined): NextResponse {
  return NextResponse.json(
    { error: { code: RU_DATA_ERROR, message: ruUnavailableMessage(req) } },
    { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } },
  );
}

const main = () => db as unknown as MainDb;

/**
 * For guards of signed-in requests (studio and app). A request from a Russian address marks the account; a person from
 * Russia who is about to change something first gets a check that ru_data answers. Returns a ready 503 or null.
 */
export async function russiaGate(userId: string, req: Request, reason: MarkReason = 'ip_request'): Promise<NextResponse | null> {
  if (!ruDataEnabled()) return null;
  try {
    if (ruRequestOf(req).russian) await markExistingUser(main(), ruStore, userId, reason);
    if (req.method !== 'GET' && req.method !== 'HEAD' && (await isRussianUser(main(), userId))) await ruStore.ping();
    return null;
  } catch (error) {
    if (isRuDataUnavailable(error)) return ruUnavailableResponse(req);
    throw error;
  }
}

/** Before a one-time code is spent: a sign-in from a Russian address needs ru_data to answer. */
export async function russiaPreflight(req?: Request | null): Promise<boolean> {
  if (!ruDataEnabled()) return true;
  const russian = req ? ruRequestOf(req).russian : !!currentRuRequest()?.russian;
  if (!russian) return true;
  try {
    await ruStore.ping();
    return true;
  } catch (error) {
    if (isRuDataUnavailable(error)) return false;
    throw error;
  }
}

/**
 * Auth.js signIn callback: an existing account signing in from a Russian address gets the mark. On failure the person
 * goes back to the login page with the error code, which the page explains in their language.
 */
export async function russiaSignIn(userId: string | undefined, req: Request | null | undefined, callbackUrl?: string): Promise<true | string> {
  if (!ruDataEnabled() || !userId || !req || !ruRequestOf(req).russian) return true;
  try {
    await markExistingUser(main(), ruStore, userId, 'ip_signin');
    return true;
  } catch (error) {
    if (!isRuDataUnavailable(error)) throw error;
    return ruLoginErrorPath(callbackUrl);
  }
}

export function ruLoginErrorPath(callbackUrl?: string | null): string {
  let autopost = false;
  try {
    autopost = !!callbackUrl && new URL(callbackUrl, 'https://tubeforge.co').pathname.startsWith('/autopost');
  } catch { /* Unknown destinations go to the site login. */ }
  return `${autopost ? '/autopost/login' : '/login'}?error=${RU_DATA_ERROR}`;
}
