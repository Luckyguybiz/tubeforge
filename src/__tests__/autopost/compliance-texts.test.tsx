/**
 * Texts that platform reviewers read: the privacy policy in six languages and its short copy on /privacy, the deletion
 * page with the status of a Meta deletion code, the footers, the help lines and the YouTube consent in the composer.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ findFirst: vi.fn() }));
vi.mock('@/server/db', () => ({ db: { auditLog: { findFirst: m.findFirst } } }));

import { autopostPrivacy } from '@/app/(legal)/autopost-copy';
import DeleteAccountPage from '@/app/(legal)/delete-account/page';
import ProductLegalPage, { generateMetadata } from '@/app/autopost/[language]/[document]/page';
import { helpCopy } from '@/app/autopost/help-copy';
import { HelpShell } from '@/app/autopost/help-copy/HelpShell';
import { documentLabels, independenceNote, marketLocales, productDocumentPath, studioLanguages, type StudioLanguage } from '@/app/autopost/market-locales';
import { Composer } from '@/app/autopost/studio/Composer';
import type { StudioChannel } from '@/app/autopost/studio/studio-api';
import * as studioApi from '@/app/autopost/studio/studio-api';
import { metaDeletionStatus, type MetaDeletionStatus } from '@/lib/autopost/meta-deletion-status';
import { deletionStatusText } from '@/app/(legal)/delete-account/status-text';

type Block = { kind: string; text?: string; items?: (string | { label: string; url: string })[] };
type Policy = { revision: string; sections: { heading: string; blocks: Block[] }[] };

const root = process.cwd();
const policies = Object.fromEntries(studioLanguages.map(lang => [lang,
  (JSON.parse(readFileSync(join(root, 'src/app/autopost/legal-copy', lang + '.json'), 'utf8')) as { privacy: Policy }).privacy])) as Record<StudioLanguage, Policy>;
const text = (value: unknown) => JSON.stringify(value);
const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html');
/** A deletion promise in days other than the 30-day refresh of YouTube data and the backup copies. */
const thirtyDayDeletion = /(deleted|removed|удаляются|удаляем|elimin\w+|exclu\w+|gelöscht|supprim\w+)[^.]{0,40}(30 days|30 дней|30 días|30 dias|30 Tagen|30 jours)/i;

afterEach(() => { cleanup(); vi.restoreAllMocks(); m.findFirst.mockReset(); });

describe('privacy policy in six languages', () => {
  it('keeps the same structure in every language', () => {
    const shape = (policy: Policy) => policy.sections.map(section => section.blocks.map(block => block.kind + ':' + (block.items?.length ?? 0)).join(','));
    for (const lang of studioLanguages) expect(shape(policies[lang]), lang).toEqual(shape(policies.en));
    expect(policies.en.sections.map(section => section.heading)).toEqual([
      'What data we collect', 'What is kept on your phone', 'Cookies in the web studio', 'Usage statistics', 'Why we need this data',
      'YouTube API Services', 'Instagram and TikTok', 'Threads, Facebook and other networks', 'How to revoke access to a channel',
      'How long we keep data', 'How to delete your account', 'Who we share data with', 'Users in Russia', 'Age', 'Changes to this policy', 'How to contact us',
    ]);
  });

  it.each(studioLanguages)('explains the database in Russia in %s', lang => {
    const section = policies[lang].sections[12];
    const all = section.blocks.map(block => [block.text ?? '', ...(block.items ?? []).filter((item): item is string => typeof item === 'string')].join(' ')).join(' ');
    for (const fact of ['Yandex Cloud', 'OVHcloud', 'VK', 'Britikov Group, Inc.']) expect(all, lang).toContain(fact);
    expect(all).not.toMatch(/[\u2013\u2014]/);
  });

  it.each(studioLanguages)('states the deletion and revocation facts in %s', lang => {
    const policy = policies[lang];
    const all = text(policy);
    expect(all).not.toMatch(/[\u2013\u2014]/);
    expect(all).not.toMatch(/myaccount\.google\.com/);
    expect(all).toContain('https://security.google.com/settings/security/permissions');
    expect(all).toContain('TubeForge');
    expect(all).not.toMatch(/Facebook application settings|настройках приложений Facebook|Facebook-App-Einstellungen|aplicaciones de Facebook|aplicativos do Facebook|applications Facebook/);
    for (const section of policy.sections) for (const block of section.blocks) {
      for (const line of [block.text ?? '', ...(block.items ?? []).filter((item): item is string => typeof item === 'string')]) {
        if (/YouTube/.test(line) && /(refresh|обновля|actualiz|atualiz|aktualisiert|actualis)/i.test(line)) continue;
        if (/(backup|копи|copias|cópias|Kopien|copies)/i.test(line)) continue;
        expect(line, lang).not.toMatch(thirtyDayDeletion);
      }
    }
    const retention = policy.sections[9].blocks[0].items as string[];
    expect(retention).toHaveLength(6);
    expect(retention.filter(item => /7/.test(item) && /6/.test(item) && /30/.test(item))).toHaveLength(1);
    expect(all.match(/ 6 (months|месяцев|meses|Monate|mois)/g)).toHaveLength(1);
    expect(retention[1]).toMatch(/7/);
    const revoke = policy.sections[8];
    expect(revoke.blocks.map(block => block.kind)).toEqual(['text', 'list', 'text', 'links']);
    expect(text(revoke)).toMatch(/Instagram/);
    expect(text(policy.sections[6])).toContain('instagram_business_basic');
    expect(text(policy.sections[6])).toContain('instagram_business_content_publish');
  });

  it('says which networks revoke at their side and which only lose our access', () => {
    const [youtube, revoked, removed, instagram] = policies.en.sections[8].blocks[1].items as string[];
    expect(youtube).toMatch(/^YouTube, TikTok and Blogger: we also send Google or TikTok a request to revoke access/);
    expect(revoked).toBe('X, VK, Bluesky and Mastodon: access is revoked at the network itself when you disconnect.');
    expect(removed).toMatch(/^LinkedIn, Pinterest, Vimeo, Telegram and the other networks: disconnecting removes our access/);
    expect(instagram).toContain('Settings, Website permissions, Apps and websites');
    expect(text(policies.en.sections[9])).toContain('we ask Google, TikTok, X, VK, Bluesky, Mastodon, PeerTube, Lemmy and Blogger to revoke our access');
    expect(text(policies.en.sections[9])).toContain('the tokens of Instagram and the other networks are deleted on our side');
  });

  it('lists the cookies the studio really sets', () => {
    const cookies = text(policies.en.sections[2]);
    for (const name of ['__Secure-authjs.session-token', '__Host-authjs.csrf-token', '__Secure-authjs.callback-url', '__Secure-authjs.state',
      '__Secure-authjs.pkce.code_verifier', '__Secure-authjs.nonce', '__Host-autopost-connect', 'autopost-language', 'tf-publishing-access', 'tf-autopost-apple-enrollment']) {
      for (const lang of studioLanguages) expect(text(policies[lang].sections[2]), lang + ' ' + name).toContain(name);
      expect(cookies).toContain(name);
    }
  });

  it('describes what is kept for each network', () => {
    const keep = policies.en.sections[7].blocks[4].items as string[];
    expect(keep.map(item => item.split(':')[0])).toEqual(['LinkedIn', 'Pinterest', 'X', 'Vimeo', 'VK', 'OK', 'Bluesky', 'Mastodon', 'Telegram',
      'Tumblr', 'Discord', 'WordPress.com', 'Blogger', 'Snapchat']);
    expect(keep[0]).toContain('60 days');
    expect(keep[8]).toMatch(/user ID, name and username, and the ID and title of each channel/);
  });

  it('says that a deletion request from Meta removes the access, name and picture and keeps the channel disconnected', () => {
    const said: Record<StudioLanguage, string[]> = {
      en: ['we delete the access we store for that account, along with the account name and picture, and give Meta a confirmation code',
        'The channel stays in your list as disconnected, with your own schedule, until you remove it.'],
      ru: ['мы удалим сохранённый доступ к этому аккаунту вместе с его названием и изображением и передадим Meta код подтверждения',
        'Канал останется в списке как отключённый, с вашим расписанием, пока вы его не удалите.'],
      es: ['eliminamos el acceso que guardamos para esa cuenta, junto con su nombre y su foto de perfil, y enviamos a Meta un código de confirmación',
        'El canal sigue en tu lista como desconectado, con tu propio calendario, hasta que lo elimines.'],
      'pt-br': ['excluímos o acesso salvo dessa conta, junto com o nome e a foto de perfil dela, e enviamos à Meta um código de confirmação',
        'O canal continua na sua lista como desconectado, com a sua agenda, até você removê-lo.'],
      de: ['löschen wir den gespeicherten Zugriff auf dieses Konto samt Name und Profilbild und übermitteln Meta einen Bestätigungscode',
        'Der Kanal bleibt getrennt und mit deinem Zeitplan in deiner Liste, bis du ihn entfernst.'],
      fr: ['nous supprimons l’accès enregistré pour ce compte, ainsi que son nom et sa photo de profil, et transmettons à Meta un code de confirmation',
        'La chaîne reste dans votre liste, déconnectée, avec votre calendrier, jusqu’à ce que vous la supprimiez.'],
    };
    for (const lang of studioLanguages) {
      const meta = policies[lang].sections[7].blocks[2].text ?? '';
      for (const phrase of said[lang]) expect(meta, lang).toContain(phrase);
      expect(meta, lang).toContain('tubeforge.co/delete-account');
    }
    expect(text(autopostPrivacy.en)).toContain('we delete the access we store for that account, along with the account name and picture, and give Meta a confirmation code you can check on the deletion page. ' + said.en[1]);
    expect(text(autopostPrivacy.ru)).toContain(said.ru[0] + ', который можно проверить на странице удаления. ' + said.ru[1]);
  });

  it('applies the same facts to the short copy on /privacy', () => {
    for (const lang of ['en', 'ru'] as const) {
      const copy = text(autopostPrivacy[lang]);
      expect(copy).not.toMatch(/myaccount\.google\.com|Facebook application settings|настройках приложений Facebook|[\u2013\u2014]/);
      expect(copy).toContain('instagram_business_content_publish');
      expect(copy).toContain('__Secure-authjs.session-token');
      expect(copy.match(/ 6 (months|месяцев)/g)).toHaveLength(1);
      expect(copy.replace(/[^.]*(refreshed or deleted|обновляются или удаляются|backups|копии)[^.]*\./g, '')).not.toMatch(thirtyDayDeletion);
    }
    expect(autopostPrivacy.en.revision).toBe('Revised 12 December 2026');
  });

  it('drops the 30-day deletion promises and long dashes from the general privacy page', () => {
    const page = readFileSync(join(root, 'src/app/(legal)/privacy/page.tsx'), 'utf8');
    expect(page).not.toMatch(/&mdash;|&ndash;|[\u2013\u2014]/);
    expect(page).not.toMatch(/(?<!refreshed or )(deleted|removed) (from our systems )?within 30 days/);
    expect(page).toContain('deleted from our working systems right away');
    expect(page).toContain('we delete the YouTube data');
  });
});

describe('product legal pages', () => {
  it.each(studioLanguages)('shows the deletion steps and the retention terms on the %s deletion page', async language => {
    const params = Promise.resolve({ language, document: 'delete-account' });
    const metadata = await generateMetadata({ params });
    expect(String(metadata.description).startsWith(policies[language].sections[10].heading + '. ')).toBe(true);
    const page = doc(renderToStaticMarkup(await ProductLegalPage({ params: Promise.resolve({ language, document: 'delete-account' }) })));
    expect([...page.querySelectorAll('article h2')].map(h => h.textContent)).toEqual([policies[language].sections[10].heading, policies[language].sections[9].heading]);
    expect(page.querySelector('footer')?.textContent).toContain(independenceNote[language]);
  });
});

describe('deletion status of a Meta confirmation code', () => {
  const code = '0123456789abcdef';

  it('reads the network and the result from the audit record', async () => {
    m.findFirst.mockResolvedValue({ action: 'autopost.instagram.data_deletion', createdAt: new Date('2026-12-09T08:00:00Z'), metadata: { confirmation: code, removed: 1, channels: 1 } });
    expect(await metaDeletionStatus(code)).toEqual({ state: 'found', network: 'instagram', receivedAt: new Date('2026-12-09T08:00:00Z'), removed: 1, channels: 1 });
    expect(m.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { action: { in: ['autopost.instagram.data_deletion', 'autopost.threads.data_deletion', 'autopost.facebook.data_deletion'] }, metadata: { path: ['confirmation'], equals: code } },
    }));
    // Requests recorded before channels were cleaned carry no channel count.
    m.findFirst.mockResolvedValue({ action: 'autopost.threads.data_deletion', createdAt: new Date('2026-12-09T08:00:00Z'), metadata: { confirmation: code, removed: 1 } });
    expect(await metaDeletionStatus(code)).toMatchObject({ network: 'threads', removed: 1, channels: 0 });
  });

  it('says what the request removed and that a cleaned channel stays disconnected', () => {
    const found = (network: 'instagram' | 'threads', removed: number, channels: number): MetaDeletionStatus =>
      ({ state: 'found', network, receivedAt: new Date('2026-12-09T08:00:00Z'), removed, channels });
    const stays = ' The channel stays in your list as disconnected, with your own schedule, until you remove it.';
    const on = 'We received this request from Meta on 9 December 2026. ';
    expect(deletionStatusText(found('instagram', 1, 1), 'en').body)
      .toBe(on + 'We deleted the Instagram access we stored for this account, along with the account name and picture.' + stays);
    expect(deletionStatusText(found('instagram', 0, 1), 'en').body)
      .toBe(on + 'We had no access stored for this Instagram account, and we deleted the account name and picture.' + stays);
    expect(deletionStatusText(found('instagram', 1, 0), 'en').body).toBe(on + 'We deleted the Instagram access we stored for this account.');
    expect(deletionStatusText(found('instagram', 0, 0), 'en').body).toBe(on + 'We had no access stored for this Instagram account, so there was nothing to delete.');
    expect(deletionStatusText(found('threads', 1, 1), 'en').body)
      .toBe(on + 'We deleted the Threads access we stored for this profile, along with the profile name and picture.' + stays);
    expect(deletionStatusText(found('threads', 0, 1), 'en').body)
      .toBe(on + 'We had no access stored for this Threads profile, and we deleted the profile name and picture.' + stays);
    expect(deletionStatusText(found('instagram', 1, 1), 'ru').body).toMatch(
      /^Запрос от Meta получен 9 декабря 2026.*\. Мы удалили сохранённый доступ к этому аккаунту Instagram вместе с его названием и изображением\. Канал остаётся в списке как отключённый, с вашим расписанием, пока вы его не удалите\.$/);
    expect(deletionStatusText(found('threads', 0, 1), 'ru').body).toMatch(
      /\. Доступа к этому профилю Threads у нас не было, а его название и изображение мы удалили\. Канал остаётся в списке как отключённый, с вашим расписанием, пока вы его не удалите\.$/);
    expect(deletionStatusText(found('threads', 0, 0), 'ru').body).toMatch(/\. Доступа к этому профилю Threads у нас не было, удалять было нечего\.$/);
  });

  it('answers not found without a query for a malformed code, and unavailable when the database fails', async () => {
    expect(await metaDeletionStatus('not-a-code')).toEqual({ state: 'not_found' });
    expect(m.findFirst).not.toHaveBeenCalled();
    m.findFirst.mockResolvedValue(null);
    expect(await metaDeletionStatus(code)).toEqual({ state: 'not_found' });
    m.findFirst.mockRejectedValue(new Error('down'));
    expect(await metaDeletionStatus(code)).toEqual({ state: 'unavailable' });
  });

  const page = async (confirmation?: string) =>
    doc(renderToStaticMarkup(await DeleteAccountPage({ searchParams: Promise.resolve(confirmation ? { confirmation } : {}) })));

  it('shows the real network and status for a known code', async () => {
    m.findFirst.mockResolvedValue({ action: 'autopost.threads.data_deletion', createdAt: new Date('2026-12-09T08:00:00Z'), metadata: { confirmation: code, removed: 1 } });
    const threads = await page(code);
    expect(threads.querySelector('[data-deletion-status="found"] h2')?.textContent).toBe('Threads data deletion completed');
    expect(threads.body.textContent).toContain('We received this request from Meta on 9 December 2026. We deleted the Threads access we stored for this profile.');
    m.findFirst.mockResolvedValue({ action: 'autopost.instagram.data_deletion', createdAt: new Date('2026-12-09T08:00:00Z'), metadata: { confirmation: code, removed: 0 } });
    const instagram = await page(code);
    expect(instagram.querySelector('[data-deletion-status="found"] h2')?.textContent).toBe('Instagram data deletion completed');
    expect(instagram.body.textContent).toContain('so there was nothing to delete');
    expect(instagram.body.textContent).not.toContain('Threads data deletion');
  });

  it('says request not found for an unknown code and shows no status without one', async () => {
    m.findFirst.mockResolvedValue(null);
    const unknown = await page('ffffffffffffffff');
    expect(unknown.querySelector('[data-deletion-status="not_found"] h2')?.textContent).toBe('Request not found');
    expect(unknown.body.textContent).not.toMatch(/deletion completed/);
    const malformed = await page('<script>');
    expect(malformed.querySelector('[data-deletion-status="not_found"]')).not.toBeNull();
    expect(malformed.querySelector('script')).toBeNull();
    const plain = await page();
    expect(plain.querySelector('[data-deletion-status]')).toBeNull();
    expect(plain.getElementById('facebook-pages')?.textContent).toContain('Facebook Settings, Apps and websites');
    expect(plain.body.textContent).not.toMatch(/[\u2013\u2014]/);
  });
});

describe('footers', () => {
  it.each(studioLanguages)('links the privacy policy and the terms on the %s help pages', lang => {
    const html = doc(renderToStaticMarkup(HelpShell({ lang, languageLabel: 'Language', supportLabel: 'Support', pathFor: code => '/' + code, children: null })));
    const footer = html.querySelector('footer')!;
    expect(footer.querySelector(`a[href="${productDocumentPath(lang, 'privacy')}"]`)?.textContent).toBe(documentLabels[lang].privacy);
    expect(footer.querySelector(`a[href="${productDocumentPath(lang, 'terms')}"]`)?.textContent).toBe(documentLabels[lang].terms);
    expect(footer.textContent).toContain(independenceNote[lang]);
  });

  it('has the independence line in every landing language, without long dashes', () => {
    for (const locale of marketLocales) {
      expect(independenceNote[locale].length).toBeGreaterThan(40);
      expect(independenceNote[locale]).not.toMatch(/[\u2013\u2014]/);
    }
    const legal = readFileSync(join(root, 'src/app/(legal)/layout.tsx'), 'utf8');
    expect(legal).toContain('independenceNote[locale]');
  });

  it('links the privacy policy and the terms in the studio', () => {
    const studio = readFileSync(join(root, 'src/app/autopost/studio/Studio.tsx'), 'utf8');
    const footer = studio.slice(studio.indexOf('<footer'), studio.indexOf('</footer>'));
    expect(footer).toContain("productDocumentPath(lang, 'privacy')");
    expect(footer).toContain("productDocumentPath(lang, 'terms')");
  });
});

describe('help lines', () => {
  it.each(studioLanguages)('asks Mastodon users to follow the server rules and says disconnecting removes our access (%s)', lang => {
    const need = helpCopy[lang].networks.mastodon.need;
    expect(need[need.length - 1]).toMatch(/mastodon\.social/);
    expect(need[need.length - 1]).toMatch(/AI|ИИ|IA|KI/);
    expect(helpCopy[lang].general.join(' ')).not.toMatch(/revokes our access|доступ отзывается|revocamos|revogamos|widerrufen wir|révoquons/);
  });
});

describe('YouTube consent in the composer', () => {
  const channel: StudioChannel = {
    id: 'test-yt', title: 'One Minute Kitchen', platform: 'youtube', thumbnail: null, subscribers: 0,
    accessEndsAt: null, connection: 'ok', available: true, autopostEnabled: true, pausedUntil: null, dailyCap: 2, stockCount: 0,
    scheduledCount: 0, failedCount: 0, quotaWaiting: 0, published7d: 0, nextPublishAt: null,
    lastPublishedAt: null, createdAt: '2026-11-01T10:00:00.000Z',
    rules: { slotTimes: [], weekdays: [], postsPerDay: 2, minGapMinutes: 40, timezone: 'UTC' },
  };

  it.each(studioLanguages)('asks to confirm the Terms of Service and Community Guidelines and links both (%s)', lang => {
    HTMLDialogElement.prototype.showModal = function() { this.open = true; };
    HTMLDialogElement.prototype.close = function() { this.open = false; };
    vi.spyOn(studioApi, 'studioRequest').mockResolvedValue({});
    render(<Composer lang={lang} channels={[channel]} initial={{ channelId: channel.id }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    const consent = screen.getByRole('checkbox').closest('label')!.textContent!;
    expect(consent).toMatch(/YouTube/);
    if (lang === 'en') expect(consent).toBe('I confirm that this video follows the YouTube Terms of Service and Community Guidelines and respects other people’s copyright and privacy rights.');
    expect(document.querySelector('a[href="https://www.youtube.com/t/terms"]')).not.toBeNull();
    expect(document.querySelector('a[href="https://www.youtube.com/howyoutubeworks/policies/community-guidelines/"]')).not.toBeNull();
  });
});
