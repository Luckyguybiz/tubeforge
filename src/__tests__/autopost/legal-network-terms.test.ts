/**
 * The terms name the rules of every network the app publishes to, and the privacy texts name the data the code really
 * keeps: the Google sign-in token and video IDs, the revocation page Google shows, and backups without Google data.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { autopostPrivacy, autopostTerms } from '@/app/(legal)/autopost-copy';
import { productDocumentPath, studioLanguages, type StudioLanguage } from '@/app/autopost/market-locales';

type Block = { kind: string; text?: string; items?: (string | { label: string; url: string })[] };
type Doc = { revision: string; sections: { heading: string; blocks: Block[] }[] };

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const copies = Object.fromEntries(studioLanguages.map(lang => [lang,
  JSON.parse(read('src/app/autopost/legal-copy/' + lang + '.json')) as { privacy: Doc; terms: Doc }])) as Record<StudioLanguage, { privacy: Doc; terms: Doc }>;
const urls = (doc: Doc) => doc.sections.flatMap(section => section.blocks.flatMap(block =>
  block.kind === 'links' ? (block.items ?? []).map(item => (item as { url: string }).url) : []));
const shortUrls = (copy: { sections: { links?: { href: string }[] }[] }) => copy.sections.flatMap(section => (section.links ?? []).map(link => link.href));

const networkTerms = [
  'https://www.youtube.com/t/terms', 'https://www.tiktok.com/legal/terms-of-service', 'https://www.facebook.com/legal/terms',
  'https://help.instagram.com/581066165581870', 'https://help.instagram.com/769983657850450', 'https://www.facebook.com/policies_center/pages_groups_events',
  'https://x.com/en/tos', 'https://help.x.com/en/rules-and-policies/x-rules', 'https://help.x.com/en/rules-and-policies/x-automation',
  'https://www.linkedin.com/legal/user-agreement', 'https://policy.pinterest.com/en/terms-of-service', 'https://vimeo.com/legal', 'https://id.vk.ru/terms',
  'https://telegram.org/tos', 'https://bsky.social/about/support/tos', 'https://www.tumblr.com/policy/en/terms-of-service', 'https://discord.com/terms',
  'https://discord.com/guidelines', 'https://automattic.com/tos/', 'https://www.snap.com/terms', 'https://values.snap.com/policy/policy-community-guidelines',
  'https://www.snap.com/terms/spotlight-terms',
];
const networkPrivacy = ['https://vimeo.com/legal/privacy/policy', 'https://id.vk.ru/privacy', 'https://values.snap.com/privacy/privacy-policy'];
const revocationPage = 'https://security.google.com/settings/security/permissions';
/** Words that would present Snapchat as offered, approved or under review. */
const snapStatus = /available|approved|under review|доступен|доступна|доступны|одобр|на проверке|рассматрива|disponible|aprobad|en revisión|dispon[ií]vel|aprovad|em análise|verfügbar|genehmigt|geprüft|Prüfung|approuv|en cours d’examen/i;
const snapLines = (texts: string[]) => texts.filter(line => /Snapchat|Snap /.test(line));

describe('terms of the networks', () => {
  it.each(studioLanguages)('links the terms of every network and says the person must follow them in %s', lang => {
    const terms = copies[lang].terms;
    for (const url of networkTerms) expect(urls(terms), lang + ' ' + url).toContain(url);
    const rules = terms.sections[3].blocks;
    // The X and Pinterest check sentence (a text block before the last one) returns with the server checks.
    expect(rules.map(block => block.kind)).toEqual(['text', 'links', 'text', 'links', 'text', 'text', 'links', 'text', 'text', 'text']);
    for (const block of rules.filter(b => b.kind === 'links')) {
      const linked = (block.items ?? []).map(item => (item as { url: string }).url);
      expect(new Set(linked).size, lang).toBe(linked.length);
    }
    expect(urls(terms)).toContain(productDocumentPath(lang, 'privacy'));
    expect(JSON.stringify(terms)).not.toMatch(/[\u2013\u2014]/);
  });

  it('uses the YouTube sentence Google asks for', () => {
    expect(copies.en.terms.sections[3].blocks[0].text).toContain('By using Auto Post Scheduler with YouTube, you agree to be bound by the YouTube Terms of Service.');
    expect(copies.en.privacy.sections[5].blocks[0].text).toContain('By using Auto Post Scheduler with YouTube, you agree to be bound by the YouTube Terms of Service.');
    expect(autopostTerms.en.sections.flatMap(section => section.paragraphs).join(' ')).toContain('By using Auto Post Scheduler with YouTube, you agree to be bound by the YouTube Terms of Service.');
  });

  it('carries the new revision of the terms', () => {
    expect(studioLanguages.map(lang => copies[lang].terms.revision)).toEqual(studioLanguages.map(lang => ({
      en: 'Revised 10 December 2026', ru: 'Редакция от 10 декабря 2026 года', es: 'Revisión del 10 de diciembre de 2026',
      'pt-br': 'Revisão de 10 de dezembro de 2026', de: 'Stand: 10. Dezember 2026', fr: 'Mise à jour le 10 décembre 2026',
    })[lang]));
    expect([autopostTerms.en.revision, autopostTerms.ru.revision]).toEqual(['Revised 10 December 2026', 'Редакция от 10 декабря 2026']);
  });

  it('gives the short copy on /terms the same links and rules', () => {
    for (const lang of ['en', 'ru'] as const) {
      const linked = shortUrls(autopostTerms[lang]);
      for (const url of networkTerms) expect(linked, lang + ' ' + url).toContain(url);
      expect(new Set(linked).size, lang).toBe(linked.length);
      const all = JSON.stringify(autopostTerms[lang]);
      expect(all).not.toMatch(/[\u2013\u2014]/);
    }
    // The X duplicate text and Pinterest board sentence returns with the server checks.
    expect(JSON.stringify(autopostTerms.en)).not.toContain('the same text for more than one of your X accounts');
  });
});

describe('Snapchat wording', () => {
  it.each(studioLanguages)('describes Snapchat only as a condition in %s', lang => {
    const { privacy, terms } = copies[lang];
    const keep = privacy.sections[7].blocks[4].items as string[];
    const snap = keep[keep.length - 1];
    expect(snap).toMatch(/^Snapchat/);
    expect(snap).toContain('snapchat-profile-api');
    expect(urls(privacy)).toContain('https://values.snap.com/privacy/privacy-policy');
    const lines = [...snapLines(keep), ...snapLines(terms.sections[3].blocks.map(block => block.text ?? ''))];
    expect(lines.length).toBeGreaterThanOrEqual(2);
    for (const line of lines) expect(line, lang).not.toMatch(snapStatus);
  });

  it('keeps the same wording in the short copy', () => {
    for (const lang of ['en', 'ru'] as const) {
      const lines = snapLines([...autopostPrivacy[lang].sections, ...autopostTerms[lang].sections].flatMap(section => section.paragraphs));
      expect(lines.length, lang).toBeGreaterThanOrEqual(2);
      for (const line of lines) expect(line, lang).not.toMatch(snapStatus);
    }
    expect(JSON.stringify(autopostPrivacy.en)).toContain('Snapchat: if you connect a Snapchat public profile, we receive its ID, display name and picture');
  });
});

describe('privacy facts', () => {
  it.each(studioLanguages)('names the YouTube data the code keeps and the networks it publishes to in %s', lang => {
    const privacy = copies[lang].privacy;
    const youtube = JSON.stringify(privacy.sections[5]);
    expect(youtube).toContain('id_token');
    expect(youtube).toContain('videos.list');
    for (const url of networkPrivacy) expect(urls(privacy), lang + ' ' + url).toContain(url);
    expect(urls(privacy)).toContain(revocationPage);
    const revoke = JSON.stringify(privacy.sections[8]);
    expect(revoke).toContain('TubeForge');
    expect(revoke).toContain('Auto Post Scheduler');
    expect(revoke).toMatch(/Discord/);
    const backups = (privacy.sections[9].blocks[0].items as string[])[5];
    expect(backups).toMatch(/ 7 /);
    expect(backups).toMatch(/Blogger/);
    expect(backups).toMatch(/SSH/);
    expect(JSON.stringify(privacy.sections[11])).toMatch(/Resend/);
    expect(JSON.stringify(privacy.sections[11])).toMatch(/Expo/);
  });

  it('keeps the short copy on /privacy in step', () => {
    for (const lang of ['en', 'ru'] as const) {
      const all = JSON.stringify(autopostPrivacy[lang]);
      for (const url of [...networkPrivacy, revocationPage]) expect(all, lang + ' ' + url).toContain(url);
      for (const fact of ['id_token', 'videos.list', 'TubeForge', 'Resend', 'Expo', 'SSH', 'Blogger']) expect(all, lang + ' ' + fact).toContain(fact);
    }
    expect(JSON.stringify(autopostPrivacy.en)).not.toContain('encrypted authorization tokens');
  });

  it('lists the YouTube data, the Limited Use rule and the real cookies on the general privacy page', () => {
    const page = read('src/app/(legal)/privacy/page.tsx');
    const youtube = page.slice(page.indexOf('id="youtube-api"'), page.indexOf('id="ispolzovanie-dannyh"'));
    expect(youtube).toContain('Limited Use requirements');
    for (const fact of ['id_token', 'videos.list', 'average view percentage', 'watch', 'subscribers gained', 'find TubeForge in the list']) expect(youtube, fact).toContain(fact);
    expect(youtube).not.toContain('myaccount.google.com');
    expect(youtube).not.toMatch(/channel metadata[^.]*may be transmitted/);
    const cookies = page.slice(page.indexOf('id="faily-cookie"'), page.indexOf('id="prava-polzovateley"'));
    for (const name of ['__Secure-authjs.session-token', '__Host-authjs.csrf-token', '__Secure-authjs.callback-url', 'local storage']) expect(cookies, name).toContain(name);
    expect(cookies).not.toContain('next-auth.');
    expect(page).toContain('kept for at most 7 days');
    expect(page).not.toMatch(/monthly copy for up to 6 months on a second server/);
  });

  it('states backups the same way on the security and DPA pages', () => {
    expect(read('src/app/(legal)/security/page.tsx')).toContain('kept for at most 7 days');
    const dpa = read('src/app/(legal)/dpa/page.tsx');
    expect(dpa).not.toContain('Up to 90 days');
    expect(dpa).toContain('up to 7 days');
  });

  it('credits YouTube API Services in the legal footer without the YouTube logo', () => {
    const layout = read('src/app/(legal)/layout.tsx');
    expect(layout).toContain('Uses YouTube API Services');
    expect(layout).not.toMatch(/YouTubeMark|Powered by YouTube/);
  });
});
