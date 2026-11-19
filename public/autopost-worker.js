const offlineCopy = {
  en: ['You’re offline', 'Reconnect to load your publishing schedule.', 'Open studio'],
  ru: ['Нет подключения', 'Подключитесь к интернету, чтобы открыть расписание публикаций.', 'Открыть студию'],
  es: ['Sin conexión', 'Conéctate a internet para cargar tu calendario de publicaciones.', 'Abrir el estudio'],
  kk: ['Интернет байланысы жоқ', 'Жарияланым кестесін ашу үшін интернетке қосылыңыз.', 'Студияны ашу'],
};

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.mode !== 'navigate' || url.origin !== self.location.origin) return;
  if (url.pathname !== '/autopost' && !url.pathname.startsWith('/autopost/')) return;

  event.respondWith(fetch(request).catch(() => {
    const language = (self.navigator.language || 'en').toLowerCase().split('-')[0];
    const locale = Object.hasOwn(offlineCopy, language) ? language : 'en';
    const [title, body, action] = offlineCopy[locale];
    const appName = locale === 'ru' ? 'Автопостинг видео' : 'Auto Post Scheduler';
    return new Response(`<!doctype html><html lang="${locale}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | ${appName}</title><style>
      *{box-sizing:border-box}body{margin:0;background:#f7f8fc;color:#15203a;font:1rem/1.55 system-ui,sans-serif}main{max-width:32rem;margin:14vh auto;padding:1.5rem}header{font-weight:650}h1{font-size:2.3rem;line-height:1.1;letter-spacing:-.04em;margin:2rem 0 .8rem}p{color:#46546c}a{display:inline-block;margin-top:.6rem;background:#2854ec;color:white;padding:.75rem 1rem;border-radius:.75rem;text-decoration:none;font-weight:600}a:focus-visible{outline:3px solid #15203a;outline-offset:3px}
      </style><main><header>${appName}</header><h1>${title}</h1><p>${body}</p><a href="/autopost/open">${action}</a></main></html>`,
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  }));
});
