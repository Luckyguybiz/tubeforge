import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';

test('sample week switches with the keyboard on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/autopost');
  const week = page.getByRole('region', { name: 'Schedule' });
  await expect(week.getByText('Breakfast pancakes')).toBeVisible();
  const day = week.getByRole('button', { name: 'Tuesday' });
  await expect(day).toBeEnabled();
  await day.press('Enter');
  await expect(day).toHaveAttribute('aria-pressed', 'true');
  await expect(week.getByText('Morning on the lake')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('support keeps the draft after a failure and acknowledges only a successful retry', async ({ page }) => {
  await page.goto('/support');
  const message = 'A local browser test for support.';
  await page.getByRole('textbox', { name: 'Your reply email' }).fill('browser-test@example.com');
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill(message);
  let attempts = 0;
  await page.route('**/api/contact', async route => {
    attempts++;
    expect(route.request().postDataJSON()).toMatchObject({ product: 'autopost', message });
    await route.fulfill({ status: attempts === 1 ? 503 : 200, json: attempts === 1 ? { error: 'Unavailable' } : { success: true } });
  });
  const send = page.getByRole('button', { name: 'Send message' });
  await send.click();
  await expect(page.getByRole('alert').filter({ hasText: 'try again' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue(message);
  await send.click();
  await expect(page.getByRole('heading', { name: 'Message received' })).toBeFocused();
  await expect(page.getByText('browser-test@example.com', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Write another message' }).click();
  await expect(page.getByRole('textbox', { name: 'Your reply email' })).toBeFocused();
  await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toBeEmpty();
  expect(attempts).toBe(2);
});

test('Auto Post has its own launch target and install icons', async ({ page, request }) => {
  await page.goto('/autopost');
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL || '')).toContain('/autopost-worker.js');
  const link = page.locator('link[rel="manifest"]');
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute('href', '/autopost/app.webmanifest');
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/autopost/apple-touch.png');
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'Auto Post Scheduler');
  const response = await request.get('/autopost/app.webmanifest');
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest).toMatchObject({ name: 'Auto Post Scheduler', id: '/autopost/studio', start_url: '/autopost/open', display: 'standalone' });
  for (const icon of manifest.icons) {
    expect((await request.get(icon.src)).headers()['content-type']).toContain('image/png');
  }
  await page.goto(manifest.start_url);
  await expect(page.getByRole('link', { name: 'Open Auto Post Scheduler' })).toBeVisible();
  await page.goto('/support');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.json');
});

test('a guest requests deletion from the public page without a mail client and can retry a failed request', async ({ page }) => {
  await page.goto('/delete-account');
  await page.getByRole('link', { name: 'Request account deletion', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Topic' })).toHaveValue('delete-account');
  const email = page.getByRole('textbox', { name: 'Account email' });
  await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'privacy@tubeforge.co' })).toBeVisible();
  await email.fill('qa@example.com');
  let attempts = 0;
  await page.route('**/api/contact', async route => {
    attempts++;
    expect(route.request().postDataJSON()).toEqual({
      product: 'autopost', topic: 'delete-account', email: 'qa@example.com', locale: 'en', website: '',
    });
    await route.fulfill({ status: attempts === 1 ? 503 : 200, json: attempts === 1 ? { error: 'unavailable' } : { success: true } });
  });
  const send = page.getByRole('button', { name: 'Request account deletion' });
  await send.click();
  await expect(page.getByRole('alert').filter({ hasText: 'try again' })).toBeVisible();
  await expect(email).toHaveValue('qa@example.com');
  await send.click();
  await expect(page.getByRole('heading', { name: 'Message received' })).toBeFocused();
  await expect(page.getByText('We will verify that you own the account before we delete it.')).toBeVisible();
  expect(attempts).toBe(2);
});

test('the studio worker recovers after its origin stops answering', async ({ page, request }) => {
  const worker = await request.get('/autopost-worker.js');
  expect(worker.ok()).toBe(true);
  const script = await worker.body();
  let connected = true;
  // A real loopback outage also disconnects Firefox and WebKit worker processes.
  const origin = createServer((req, res) => {
    if (!connected) { req.socket.destroy(); return; }
    if (req.url === '/autopost-worker.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' }).end(script);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' }).end('<h1>Online</h1>');
  });
  await new Promise<void>(resolve => origin.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + (origin.address() as AddressInfo).port;
  try {
    await page.goto(base + '/autopost');
    await page.evaluate(() => navigator.serviceWorker.register('/autopost-worker.js', { scope: '/autopost' }).then(() => true));
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL || '')).toContain('/autopost-worker.js');
    connected = false;
    await page.goto(base + '/autopost/open?connection=offline');
    await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible();
    connected = true;
    await page.getByRole('link', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'Online' })).toBeVisible();
    await expect(page).toHaveURL(base + '/autopost/open?connection=offline');
  } finally {
    origin.closeAllConnections();
    await new Promise<void>(resolve => origin.close(() => resolve()));
  }
});

test('an installation from a localized landing opens in that language under the same app ID', async ({ page, request }) => {
  await page.goto('/autopost/fr');
  const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute('href');
  const response = await request.get(manifestUrl!);
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest).toMatchObject({ lang: 'fr', id: '/autopost/studio', start_url: '/autopost/open?lang=fr' });
  await page.goto(manifest.start_url);
  await expect(page.getByRole('link', { name: 'Ouvrir le studio web' })).toBeVisible();
  await expect(page.locator('main[lang="fr"]')).toBeVisible();
});

for (const device of [
  { name: 'iPhone Safari', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1', instruction: /Partager/ },
  { name: 'Android Firefox', userAgent: 'Mozilla/5.0 (Android 14; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0', instruction: /Firefox/ },
]) {
  test.describe('home screen install in ' + device.name, () => {
    test.use({ userAgent: device.userAgent, viewport: { width: 360, height: 780 }, hasTouch: true });
    test('shows localized menu instructions and returns focus to the install button', async ({ page }) => {
      await page.goto('/autopost/fr');
      const install = page.getByRole('button', { name: 'Installer le studio web' });
      await install.click({ timeout: 5000 });
      const guide = page.getByRole('dialog', { name: 'Installer le studio web' });
      await expect(guide).toBeVisible();
      await expect(guide).toContainText(device.instruction);
      await guide.getByRole('button', { name: 'Fermer' }).click();
      await expect(guide).not.toBeVisible();
      await expect(install).toBeFocused();
    });
    test('hides the installation action when launched from the home screen', async ({ page }) => {
      await page.addInitScript(() => {
        const match = window.matchMedia.bind(window);
        window.matchMedia = query => {
          const result = match(query);
          if (query === '(display-mode: standalone)') Object.defineProperty(result, 'matches', { value: true });
          return result;
        };
      });
      await page.goto('/autopost/fr');
      await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toContain('/autopost-worker.js');
      await page.evaluate(() => window.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true })));
      await expect(page.getByRole('button', { name: 'Installer le studio web' })).toHaveCount(0);
    });
  });
}

test('a native install offer takes precedence and is consumed once', async ({ page }) => {
  await page.goto('/autopost');
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toContain('/autopost-worker.js');
  await page.evaluate(() => window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: async () => { document.documentElement.dataset.installCalls = '1'; },
  })));
  const button = page.getByRole('button', { name: 'Install web studio' });
  await button.click();
  await expect(page.locator('html')).toHaveAttribute('data-install-calls', '1');
  await expect(button).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the channel link keeps its workspace destination through signed-out entry', async ({ page }) => {
  await page.goto('/autopost/studio?view=channels', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Sign in to Auto Post Scheduler', exact: true })).toBeVisible();
  const url = new URL(page.url());
  expect(url.pathname).toBe('/autopost/login');
  expect(url.searchParams.get('callbackUrl')).toBe('/autopost/studio?view=channels');
});

test('a visitor can find the Android test and sign in before deciding to request an invitation', async ({ page }) => {
  await page.goto('/autopost', { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: 'Join the Android test', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Android closed test' })).toBeVisible();
  const signIn = page.getByRole('link', { name: 'Sign in to request an invitation' });
  await expect(signIn).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await signIn.click();
  await expect(page.getByRole('heading', { name: 'Sign in to Auto Post Scheduler', exact: true })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('callbackUrl')).toBe('/autopost/android-test');
});

test('a shared Russian invitation keeps its language and card through sign-in', async ({ page }) => {
  await page.goto('/autopost/android-test?lang=ru', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Закрытый тест Android' })).toBeVisible();
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Закрытый тест Android | Автопостинг видео');
  await page.getByRole('link', { name: 'Войти для подачи заявки' }).click();
  await expect(page.getByRole('heading', { name: 'Вход в «Автопостинг видео»', exact: true })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('callbackUrl')).toBe('/autopost/android-test?lang=ru');
});

test('the French entry, Portuguese calendar and German test link work at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/autopost/fr');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Planifiez vos vidéos et Shorts YouTube');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://tubeforge.co/autopost/fr');
  await page.locator('header summary').click();
  await page.getByRole('link', { name: 'Português (Brasil)' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Agende seus vídeos e Shorts no YouTube');
  await page.getByRole('button', { name: 'terça-feira' }).click();
  await expect(page.getByText('Manhã no lago')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto('/autopost/de');
  await page.getByRole('link', { name: 'Zum Android-Test' }).click();
  await expect(page.getByRole('heading', { name: 'Geschlossener Android-Test' })).toBeVisible();
  await page.getByRole('link', { name: 'Anmelden und Einladung anfordern' }).click();
  await expect(page.getByRole('heading', { name: 'Bei Auto Post Scheduler anmelden' })).toBeVisible();
});

test('localized policies, contact and studio sign-in keep the selected product language', async ({ page }) => {
  await page.goto('/autopost/de');
  await page.getByRole('link', { name: 'Datenschutz', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Datenschutzerklärung');
  await expect(page.locator('main')).toHaveAttribute('lang', 'de');
  await page.goto('/autopost/fr/delete-account');
  await expect(page.getByRole('link',{name:'privacy@tubeforge.co'})).toBeVisible();
  await page.getByRole('link', { name: 'Demander la suppression du compte' }).click();
  await expect(page.getByRole('textbox', { name: 'Adresse e-mail du compte' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Demander la suppression du compte' })).toBeVisible();
  await page.goto('/support?lang=es');
  await expect(page.locator('main')).toHaveAttribute('lang','es');
  await page.goto('/support?lang=pt-br');
  await expect(page.getByRole('heading', { name: 'Falar com o suporte' })).toBeVisible();
  await page.goto('/autopost/studio?view=channels&lang=fr');
  await expect(page.getByRole('heading', { name: 'Se connecter à Auto Post Scheduler' })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('callbackUrl')).toBe('/autopost/studio?view=channels&lang=fr');
});

test('a young visitor gets a local error before the email form and can open the demo', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => { if(request.method()==='POST') requests.push(new URL(request.url()).pathname); });
  await page.goto('/autopost/login?register=1&callbackUrl='+encodeURIComponent('/autopost/studio?lang=fr'));
  await page.getByLabel('Votre âge en années').fill('12');
  await page.getByRole('button',{name:'Continuer',exact:true}).click();
  await expect(page.locator('main').getByRole('alert')).toHaveText(/indisponible pour l’âge indiqué/);
  await expect(page.getByLabel('Adresse e-mail')).toHaveCount(0);
  expect(requests.filter(url=>url.includes('autopost-access')||url.includes('email/send'))).toEqual([]);
  await page.getByRole('link',{name:'Ouvrir la démo'}).click();
  await expect(page).toHaveURL(/\/autopost\/fr\/demo$/);
  await expect(page.getByRole('heading',{level:1})).toHaveText('Essayez le calendrier vidéo');
});

test('a visitor schedules, moves, restores and removes a sample without contacting a publishing API', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', req => { const url = new URL(req.url()); if (/^\/api\/v1\//.test(url.pathname)) requests.push(url.pathname); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/autopost');
  await page.getByRole('link', { name: 'Try the demo', exact: true }).click();
  const form = page.getByRole('form');
  await form.getByLabel('Sample video').selectOption('kitchen-2');
  await form.getByLabel('Time', { exact: true }).fill('09:30');
  await form.getByRole('button', { name: 'Add to schedule' }).click();
  await expect(form.getByRole('alert')).toContainText('already has a video');
  await form.getByLabel('Time', { exact: true }).fill('16:45');
  await form.getByRole('button', { name: 'Add to schedule' }).click();
  const row = page.locator('li').filter({ has: page.locator('time[datetime="16:45"]') }).getByRole('button', { name: /Breakfast pancakes/ });
  await expect(row).toBeFocused();
  await row.click();
  await form.getByLabel('Publishing day').selectOption('2');
  await form.getByLabel('Time', { exact: true }).fill('08:20');
  await form.getByRole('button', { name: 'Save changes' }).click();
  const moved = page.locator('li').filter({ has: page.locator('time[datetime="08:20"]') }).getByRole('button', { name: /Breakfast pancakes/ });
  await expect(moved).toBeVisible();
  await page.reload();
  await page.getByRole('group', { name: 'Choose a day' }).getByRole('button').nth(2).click();
  await moved.click();
  await form.getByRole('button', { name: 'Remove from schedule' }).click();
  await expect(page.getByText('No videos scheduled for this day.')).toBeVisible();
  await page.locator('header summary').click();
  await page.getByRole('link', { name: 'Français', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Essayez le calendrier vidéo');
  await expect(page.getByRole('link', { name: 'Ouvrir mon studio' })).toHaveAttribute('href', '/autopost/studio?lang=fr');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(requests).toEqual([]);
});

test('the demo remains usable when storage is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('Disabled', 'SecurityError'); } });
  });
  await page.goto('/autopost/ru/demo');
  const form = page.getByRole('form');
  await form.getByLabel('Время', { exact: true }).fill('19:45');
  await form.getByRole('button', { name: 'Добавить в расписание' }).click();
  await expect(page.getByRole('button', { name: /19:45.*У самого моря/ })).toBeVisible();
});

test('an eligible German visitor reaches the sign-in form without sending an email', async ({ page }) => {
  await page.goto('/autopost/login?register=1&callbackUrl='+encodeURIComponent('/autopost/studio?lang=de'));
  await page.getByLabel('Dein Alter in Jahren').fill('22');
  const accepted=page.waitForResponse(r=>r.url().endsWith('/api/v1/autopost-access') && r.request().method()==='POST');
  await page.getByRole('button',{name:'Weiter',exact:true}).click();
  expect((await accepted).status()).toBe(200);
  await expect(page.getByLabel('E-Mail-Adresse',{exact:true})).toBeVisible();
});


test('returning web visitors see sign-in before any age question',async ({page})=>{
  await page.goto('/autopost/login?callbackUrl='+encodeURIComponent('/autopost/studio?lang=ru'));
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await expect(page.locator('input[inputmode="numeric"]')).toHaveCount(0);
  await page.getByRole('button',{name:'Создать аккаунт',exact:true}).click();
  await expect(page.locator('input[inputmode="numeric"]')).toBeVisible();
});

test('Kazakh calendars keep local weekday and month names in Chromium', async ({ page }) => {
  await page.goto('/autopost/kk');
  await expect(page.getByRole('button', { name: 'дүйсенбі', exact: true })).toBeVisible();
  await page.goto('/autopost/kk/demo');
  const weekdays = /дүйсенбі|сейсенбі|сәрсенбі|бейсенбі|жұма|сенбі|жексенбі/i;
  const months = /қаңтар|ақпан|наурыз|сәуір|мамыр|маусым|шілде|тамыз|қыркүйек|қазан|қараша|желтоқсан/i;
  const day = page.getByRole('group', { name: 'Күнді таңдаңыз', exact: true }).getByRole('button').first();
  await expect(day).toHaveAccessibleName(weekdays);
  await expect(day).toHaveAccessibleName(months);
  await expect(page.locator('main h3').first()).toHaveText(weekdays);
});
