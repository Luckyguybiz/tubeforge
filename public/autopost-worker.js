const offlineCopy = {
  en: ['You’re offline', 'Reconnect to open this page.', 'Try again'],
  ru: ['Нет подключения', 'Подключитесь к интернету, чтобы открыть эту страницу.', 'Повторить'],
  es: ['Sin conexión', 'Conéctate a internet para abrir esta página.', 'Volver a intentar'],
  'pt-BR': ['Sem conexão', 'Conecte-se à internet para abrir esta página.', 'Tentar novamente'],
  de: ['Keine Internetverbindung', 'Stelle die Internetverbindung wieder her, um diese Seite zu öffnen.', 'Erneut versuchen'],
  fr: ['Pas de connexion', 'Reconnectez-vous à Internet pour ouvrir cette page.', 'Réessayer'],
  kk: ['Интернет байланысы жоқ', 'Осы бетті ашу үшін интернетке қосылыңыз.', 'Қайталап көру'],
};

function offlineLocale(url) {
  const candidates = [url.pathname.split('/')[2], url.searchParams.get('lang'),
    ...(self.navigator.languages || []), self.navigator.language];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const language = candidate.toLowerCase().split('-')[0];
    const locale = language === 'pt' ? 'pt-BR' : language;
    if (Object.hasOwn(offlineCopy, locale)) return locale;
  }
  return 'en';
}

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.mode !== 'navigate' || url.origin !== self.location.origin) return;
  if (url.pathname !== '/autopost' && !url.pathname.startsWith('/autopost/')) return;

  event.respondWith(fetch(request).catch(() => {
    const locale = offlineLocale(url);
    const [title, body, action] = offlineCopy[locale];
    const appName = locale === 'ru' ? 'Автопостинг видео' : 'Auto Post Scheduler';
    return new Response(`<!doctype html><html lang="${locale}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | ${appName}</title><style>
      *{box-sizing:border-box}body{margin:0;background:#f7f8fc;color:#15203a;font:1rem/1.55 system-ui,sans-serif}main{max-width:32rem;margin:14vh auto;padding:1.5rem}header{font-weight:650}h1{font-size:2.3rem;line-height:1.1;letter-spacing:-.04em;margin:2rem 0 .8rem}p{color:#46546c}a{display:inline-block;margin-top:.6rem;background:#2854ec;color:white;padding:.75rem 1rem;border-radius:.75rem;text-decoration:none;font-weight:600}a:focus-visible{outline:3px solid #15203a;outline-offset:3px}
      </style><main><header>${appName}</header><h1>${title}</h1><p>${body}</p><a href="">${action}</a></main></html>`,
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  }));
});
