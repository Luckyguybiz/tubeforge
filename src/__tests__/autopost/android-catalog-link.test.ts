import { expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AutopostLanding } from '@/app/autopost/AutopostLanding';
import { marketLocales } from '@/app/autopost/market-locales';
import { landingMessages } from '@/app/autopost/landing-content';

it.each(marketLocales)('offers the browser-accessible catalog alongside the signed APK in %s', async locale => {
  const page = { locale, messages: await landingMessages(locale, true) };
  const catalog = 'https://apps.obtainium.imranr.dev/apps?q=Auto%20Post%20Scheduler';
  const active = renderToStaticMarkup(createElement(AutopostLanding, { page, androidDownload: true }));
  const missing = renderToStaticMarkup(createElement(AutopostLanding, { page, androidDownload: false }));
  const doc = new DOMParser().parseFromString(active, 'text/html');
  const links = doc.querySelectorAll(`a[href="${catalog}"]`);
  expect(links).toHaveLength(1);
  expect(links[0].textContent).toContain('Obtainium');
  expect(links[0].closest('details')).toBeNull();
  expect(active).toContain('obtainium://app/');
  expect(missing).not.toContain(catalog);
});

it.each(marketLocales)('shows the official GetApps listing even if the local APK is unavailable in %s', async locale => {
  const store = 'https://global.app.mi.com/details?id=co.tubeforge.autopost';
  for (const available of [false, true]) {
    const page = { locale, messages: await landingMessages(locale, available) };
    const html = renderToStaticMarkup(createElement(AutopostLanding, { page, androidDownload: available }));
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const links = doc.querySelectorAll(`#download a[href="${store}"]`);
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toContain('GetApps');
    expect(page.messages.releaseAnswer).toContain('GetApps');
    expect(doc.querySelector('a[download]') !== null).toBe(available);
  }
});
