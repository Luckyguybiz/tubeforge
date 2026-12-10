import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { socialCaption } from '@/lib/autopost/social/caption';
import { Composer } from '@/app/autopost/studio/Composer';
import { ChannelsPanel } from '@/app/autopost/studio/ChannelsPanel';
import { Studio } from '@/app/autopost/studio/Studio';
import LoginScreen from '@/components/auth/LoginScreen';
import { marketLocales, productDocumentPath, productName, studioLanguages } from '@/app/autopost/market-locales';
import type { StudioChannel, StudioData } from '@/app/autopost/studio/studio-api';
import * as studioApi from '@/app/autopost/studio/studio-api';

const nav = vi.hoisted(() => ({ query: '' }));
const auth = vi.hoisted(() => ({ signOut: vi.fn() }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(nav.query),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('next-auth/react', () => ({
  useSession: () => ({ status: 'unauthenticated' }),
  getProviders: async () => ({}),
  signIn: vi.fn(),
  signOut: auth.signOut,
}));

const base: StudioChannel = {
  id: 'test-yt', title: 'One Minute Kitchen', platform: 'youtube', thumbnail: null, subscribers: 0,
  accessEndsAt: null, connection: 'ok', available: true, autopostEnabled: true, pausedUntil: null, dailyCap: 2, stockCount: 0,
  scheduledCount: 0, failedCount: 0, quotaWaiting: 0, published7d: 0, nextPublishAt: null,
  lastPublishedAt: null, createdAt: '2026-11-01T10:00:00.000Z',
  rules: { slotTimes: [], weekdays: [], postsPerDay: 2, minGapMinutes: 40, timezone: 'UTC' },
};
const allNetworks = { youtube: true, instagram: true, tiktok: true, facebook: true, bluesky: true, threads: true, linkedin: true, pinterest: true };
const dashes = /[\u2013\u2014]/;

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  URL.createObjectURL = vi.fn(() => 'blob:qa-video');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); auth.signOut.mockReset(); nav.query = ''; localStorage.clear(); });

/** Loads the preview metadata the browser would read from the chosen file. */
function loadVideo(seconds: number, width = 0, height = 0) {
  const video = screen.getByLabelText(/Video preview|Предпросмотр ролика/, { selector: 'video' });
  Object.defineProperty(video, 'duration', { configurable: true, value: seconds });
  Object.defineProperty(video, 'videoWidth', { configurable: true, value: width });
  Object.defineProperty(video, 'videoHeight', { configurable: true, value: height });
  fireEvent.loadedMetadata(video);
}

describe('post text without a prefilled title', () => {
  it('builds the post from the description alone when the title is empty', () => {
    expect(socialCaption('', 'Morning walk')).toBe('Morning walk');
    expect(socialCaption('   ', '  Morning walk\nby the lake  ')).toBe('Morning walk\nby the lake');
    expect(socialCaption('', null)).toBe('');
    expect(socialCaption('Walk', 'Lake')).toBe('Walk\n\nLake');
  });

  it('never copies the file name into the title, on open or on a later pick', () => {
    const ig = { ...base, id: 'ig:1784', platform: 'instagram' as const };
    render(<Composer lang="en" channels={[ig]} initial={{ channelId: ig.id, file: new File(['v'], 'holiday clip.mp4', { type: 'video/mp4' }) }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Title')).toHaveValue('');
    fireEvent.change(screen.getByLabelText('Replace video'), { target: { files: [new File(['v'], 'second take.mov', { type: 'video/quicktime' })] } });
    expect(screen.getByLabelText('Title')).toHaveValue('');
  });

  it('sends an Instagram Reel with the description as its only text', async () => {
    const ig = { ...base, id: 'ig:1784', platform: 'instagram' as const };
    vi.spyOn(studioApi, 'uploadStudioVideo').mockResolvedValue({ fileId: 'fixture' });
    const create = vi.spyOn(studioApi, 'studioRequest').mockResolvedValue({ post: { id: 'saved' } });
    render(<Composer lang="en" channels={[ig]} initial={{ channelId: ig.id, file: new File(['v'], 'clip.mp4', { type: 'video/mp4' }) }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Title')).not.toBeRequired();
    fireEvent.change(screen.getByRole('textbox', { name: /Description/ }), { target: { value: 'Morning walk #lake' } });
    expect(document.getElementById('studio-caption-count')).toHaveTextContent('18 / 2200');
    fireEvent.click(screen.getByRole('checkbox'));
    const submit = screen.getByRole('button', { name: 'Schedule video' });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(JSON.parse(String(create.mock.calls[0][1]?.body))).toMatchObject({ title: '', description: 'Morning walk #lake' });
  });

  it('still asks for a title when a YouTube channel is selected', () => {
    render(<Composer lang="en" channels={[base]} initial={{ channelId: base.id, file: new File(['v'], 'clip.mp4', { type: 'video/mp4' }) }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Title')).toBeRequired();
    expect(screen.getByLabelText('Title')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Title' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Schedule video' })).toBeDisabled();
  });

  it.each([
    ['en', 'Add a title.'], ['ru', 'Добавьте название.'], ['es', 'Añade un título.'],
    ['pt-br', 'Adicione um título.'], ['de', 'Füge einen Titel hinzu.'], ['fr', 'Ajoutez un titre.'],
  ] as const)('asks for a title in %s if the server refuses a post without one', async (lang, text) => {
    const fb = { ...base, id: 'fb:1', platform: 'facebook' as const };
    vi.spyOn(studioApi, 'uploadStudioVideo').mockResolvedValue({ fileId: 'fixture' });
    vi.spyOn(studioApi, 'studioRequest').mockRejectedValue(new studioApi.StudioError('title_empty', 'Add a title'));
    render(<Composer lang={lang} channels={[fb]} initial={{ channelId: fb.id, file: new File(['v'], 'clip.mp4', { type: 'video/mp4' }) }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.submit(document.querySelector('form')!);
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });
});

describe('Meta video checks before submit', () => {
  const facebook = { ...base, id: 'fb:9', title: 'Kitchen Page', platform: 'facebook' as const };
  const instagram = { ...base, id: 'ig:1784', title: 'kitchen', platform: 'instagram' as const };
  const facebookRule = 'Facebook accepts Reels from 3 to 90 seconds long in vertical 9:16, at least 540×960.';
  const instagramRule = 'Instagram accepts Reels in MP4 and MOV from 3 seconds to 15 minutes long, up to 300 MB.';

  function compose(channel: StudioChannel, file: File) {
    render(<Composer lang="en" channels={[channel]} initial={{ channelId: channel.id, file }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    fireEvent.change(screen.getByRole('textbox', { name: /Description/ }), { target: { value: 'Reel' } });
    fireEvent.click(screen.getByRole('checkbox'));
    return screen.getByRole('button', { name: 'Schedule video' });
  }

  it('names the Facebook Reel rules before a file is chosen', () => {
    render(<Composer lang="en" channels={[facebook]} initial={{ channelId: facebook.id }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText(facebookRule)).toBeInTheDocument();
  });

  it.each([
    ['too long', 120, 1080, 1920],
    ['too short', 2, 1080, 1920],
    ['horizontal', 30, 1920, 1080],
    ['square', 30, 1080, 1080],
    ['smaller than 540x960', 30, 360, 640],
  ])('blocks a Facebook Reel that is %s and says why', (_case, seconds, width, height) => {
    const submit = compose(facebook, new File(['v'], 'clip.mp4', { type: 'video/mp4' }));
    loadVideo(seconds, width, height);
    expect(submit).toBeDisabled();
    expect(screen.getAllByText(facebookRule).length).toBeGreaterThan(0);
  });

  it.each([[30, 1080, 1920], [90, 540, 960], [3, 720, 1280], [45, 1080, 1918]])('accepts a %s-second %sx%s Facebook Reel', (seconds, width, height) => {
    const submit = compose(facebook, new File(['v'], 'clip.mp4', { type: 'video/mp4' }));
    loadVideo(seconds, width, height);
    expect(submit).toBeEnabled();
  });

  it('blocks Instagram files outside MP4 and MOV, over 300 MB, shorter than 3 seconds or longer than 15 minutes', () => {
    const webm = compose(instagram, new File(['v'], 'clip.webm', { type: 'video/webm' }));
    expect(webm).toBeDisabled();
    expect(screen.getAllByText(instagramRule).length).toBeGreaterThan(0);
    cleanup();
    const large = new File(['v'], 'clip.mov', { type: 'video/quicktime' });
    Object.defineProperty(large, 'size', { value: 300_000_001 });
    expect(compose(instagram, large)).toBeDisabled();
    cleanup();
    let submit = compose(instagram, new File(['v'], 'clip.mp4', { type: 'video/mp4' }));
    loadVideo(2, 1080, 1920);
    expect(submit).toBeDisabled();
    cleanup();
    submit = compose(instagram, new File(['v'], 'clip.mp4', { type: 'video/mp4' }));
    loadVideo(901, 1080, 1920);
    expect(submit).toBeDisabled();
    cleanup();
    submit = compose(instagram, new File(['v'], 'clip.mp4', { type: 'video/mp4' }));
    loadVideo(60, 1920, 1080);
    expect(submit).toBeEnabled();
  });

  it('offers only MP4 and MOV in the picker for Instagram', () => {
    render(<Composer lang="en" channels={[instagram]} initial={{ channelId: instagram.id }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText(instagramRule)).toBeInTheDocument();
    expect(document.querySelector('input[data-field="video"]')?.getAttribute('accept')).toBe('video/mp4,video/quicktime,.mp4,.mov');
  });

  it('keeps the Threads checks', () => {
    const threads = { ...base, id: 'threads:31', title: '@demo', platform: 'threads' as const };
    const submit = compose(threads, new File(['v'], 'clip.webm', { type: 'video/webm' }));
    expect(submit).toBeDisabled();
    expect(screen.getAllByText('Threads accepts MP4 and MOV videos up to 1 GB and 5 minutes long.').length).toBeGreaterThan(0);
  });

  it.each(studioLanguages)('has the Facebook and Instagram rules in %s without long dashes', lang => {
    render(<Composer lang={lang} channels={[facebook]} initial={{ channelId: facebook.id }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    const hint = document.querySelector('input[data-field="video"]')!.closest('label')!.textContent!;
    expect(hint).toMatch(/90/);
    expect(hint).toMatch(/9:16/);
    expect(hint).toMatch(/540×960/);
    expect(hint).not.toMatch(dashes);
  });
});

describe('Facebook consent', () => {
  const facebook = { ...base, id: 'fb:9', title: 'Kitchen Page', platform: 'facebook' as const };
  it.each(studioLanguages)('says the Reel is public on the Page, may be shown in Facebook Reels, and links the Facebook Terms (%s)', lang => {
    render(<Composer lang={lang} channels={[facebook]} initial={{ channelId: facebook.id }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    const consent = screen.getByRole('checkbox').closest('label')!.textContent!;
    expect(consent).toMatch(/Facebook/);
    expect(consent).toMatch(/Reels/);
    expect(consent).not.toMatch(dashes);
    if (lang === 'en') expect(consent).toBe('I confirm this Reel will be published publicly on the selected Facebook Page and can be shown in Facebook Reels.');
    const terms = document.querySelector('a[href="https://www.facebook.com/terms.php"]');
    expect(terms?.textContent).toMatch(/Facebook/);
  });

  it('keeps the YouTube consent unchanged and adds no Facebook link there', () => {
    render(<Composer lang="en" channels={[base]} initial={{ channelId: base.id }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole('checkbox').closest('label')!.textContent).toBe('I confirm that this video follows the YouTube Terms of Service and Community Guidelines and respects other people’s copyright and privacy rights.');
    expect(document.querySelector('a[href="https://www.facebook.com/terms.php"]')).toBeNull();
  });
});

describe('disconnect dialog says what happens at each network', () => {
  const answer = (channel: StudioChannel, lang: (typeof studioLanguages)[number] = 'en') => {
    render(<ChannelsPanel lang={lang} data={{ networks: allNetworks, channels: [channel], posts: [] }}
      connect={() => {}} opening={null} create={() => {}} refresh={() => {}} onRulesSaved={() => {}} />);
    const button = screen.getAllByRole('button').find(b => (b.getAttribute('aria-label') ?? '').endsWith(' ' + channel.title))!;
    fireEvent.click(button);
    return screen.getByRole('alertdialog').querySelector('#studio-confirm-body')!.textContent!;
  };

  it.each([['youtube', 'Google'], ['tiktok', 'TikTok'], ['bluesky', 'Bluesky']] as const)('revokes %s access at %s', (platform, at) => {
    const body = answer({ ...base, platform });
    expect(body).toContain('We revoke our access to the account at ' + at);
    expect(body).not.toMatch(/delete our access tokens/);
  });

  it.each([
    ['instagram', 'To remove the app in Instagram as well, open Settings, Website permissions, Apps and websites.'],
    ['facebook', 'To remove the app in Facebook as well, open Settings, Apps and websites (on some accounts it is listed under Business integrations).'],
    ['threads', 'To remove the app in Threads as well, open Settings, Account, Website permissions.'],
    ['linkedin', 'The app may stay listed in your LinkedIn settings until you remove it there.'],
    ['pinterest', 'The app may stay listed in your Pinterest settings until you remove it there.'],
  ] as const)('only deletes our tokens for %s and says where to remove the app', (platform, where) => {
    const body = answer({ ...base, platform });
    expect(body).toContain('We delete our access tokens');
    expect(body).toContain(where);
    expect(body).not.toMatch(/revoke/i);
  });

  it.each(studioLanguages)('tells the two cases apart in %s', lang => {
    const instagram = answer({ ...base, platform: 'instagram' }, lang);
    cleanup();
    const youtube = answer({ ...base, platform: 'youtube' }, lang);
    expect(instagram).not.toBe(youtube);
    expect(instagram).toMatch(/Instagram/);
    expect(youtube).toMatch(/Google/);
    for (const text of [instagram, youtube]) expect(text).not.toMatch(dashes);
  });
});

describe('what the studio receives before connecting', () => {
  const panel = (lang: (typeof studioLanguages)[number], extra: Partial<StudioData> = {}) => {
    const html = renderToStaticMarkup(<ChannelsPanel lang={lang} data={{ networks: allNetworks, tiktokWebConnect: true, channels: [], posts: [], ...extra }}
      connect={() => {}} opening={null} create={() => {}} refresh={() => {}} onRulesSaved={() => {}} />);
    return new DOMParser().parseFromString(html, 'text/html');
  };
  const row = (doc: Document, name: string) => Array.from(doc.querySelectorAll('li')).find(li => li.querySelector('h3')?.textContent === name)!;

  it.each(studioLanguages)('shows the data line and the privacy link for every network in %s', lang => {
    const doc = panel(lang, { vimeo: { canConnect: true, accountIds: [] }, mastodon: { canConnect: true, accountIds: [] } });
    for (const name of ['YouTube', 'Instagram', 'TikTok', 'Facebook', 'Bluesky', 'Threads', 'LinkedIn', 'Pinterest']) {
      const item = row(doc, name);
      const link = item.querySelector<HTMLAnchorElement>('a[href="' + productDocumentPath(lang, 'privacy') + '"]');
      expect(link, name).not.toBeNull();
      expect(item.textContent).toMatch(name === 'YouTube' ? /TubeForge/ : /ID/);
      expect(item.textContent).not.toMatch(dashes);
    }
    for (const id of ['studio-vimeo', 'studio-mastodon']) {
      const section = doc.getElementById(id)!.closest('section')!;
      expect(section.querySelector('a[href="' + productDocumentPath(lang, 'privacy') + '"]'), id).not.toBeNull();
      expect(section.textContent).toMatch(/ID/);
    }
  });

  it('says what each kind of account gives us', () => {
    const doc = panel('en');
    expect(row(doc, 'LinkedIn').textContent).toContain('We receive the account ID, name and picture, and permission to publish videos.');
    expect(row(doc, 'Facebook').textContent).toContain('We receive the ID, name and picture of each Page you choose, and permission to publish Reels on it.');
    expect(row(doc, 'Pinterest').textContent).toContain('We receive the account ID, name and picture, your boards, and permission to publish Pins.');
    expect(row(doc, 'YouTube').textContent).toContain('We ask for two permissions: to upload your videos and to see the channel name and picture. Google will show the name TubeForge, the service behind Auto Post Scheduler. Access is kept on our server, and you can disconnect the channel at any time.');
  });

  it.each(studioLanguages)('says before Google opens that its screen names TubeForge, the service behind the studio (%s)', lang => {
    const text = row(panel(lang), 'YouTube').textContent!;
    expect(text).toContain('TubeForge');
    expect(text).toContain(productName(lang));
    expect(text).not.toContain('{product}');
    expect(text).not.toMatch(dashes);
  });

  it('keeps the privacy link clickable above the row-wide connect button', () => {
    const link = row(panel('en'), 'LinkedIn').querySelector('a')!;
    expect(link.className).toMatch(/relative/);
    expect(link.className).toMatch(/z-10/);
  });

  it('shows no data line where nothing can be connected yet', () => {
    const doc = panel('en', { networks: { ...allNetworks, threads: false }, tiktokWebConnect: false });
    expect(row(doc, 'Threads').querySelector('a')).toBeNull();
    expect(row(doc, 'TikTok').textContent).not.toMatch(/We receive/);
  });
});

describe('network marks', () => {
  const markOf = (li: Element) => li.querySelector('svg')!;

  it('draws every network in its own colours or plain black, never greyed, whether connected, locked or not', () => {
    const connected = { ...base, platform: 'linkedin' as const, id: 'urn:li:person:1' };
    for (const networks of [allNetworks, { ...allNetworks, facebook: false, linkedin: false, youtube: false }]) {
      const html = renderToStaticMarkup(<ChannelsPanel lang="en" data={{ networks, channels: [connected], posts: [] }}
        connect={() => {}} opening={null} create={() => {}} refresh={() => {}} onRulesSaved={() => {}} />);
      const doc = new DOMParser().parseFromString(html, 'text/html');
      expect(html).not.toMatch(/#eff1f5|#647084|grayscale/i);
      const rows = Array.from(doc.querySelectorAll('section[aria-labelledby="studio-add-channels"] li'));
      const colours = (name: string) => markOf(rows.find(li => li.querySelector('h3')?.textContent === name)!).outerHTML;
      expect(colours('YouTube')).toContain('#FF0000');
      expect(colours('Facebook')).toContain('#0866FF');
      expect(colours('LinkedIn')).toContain('#0A66C2');
      expect(colours('Pinterest')).toContain('#E60023');
      expect(colours('Bluesky')).toContain('#1185FE');
      expect(colours('TikTok')).toContain('#000000');
      expect(colours('Threads')).toContain('#000000');
      expect(colours('Instagram')).toContain('#000000');
    }
  });

  it('draws the Vimeo mark in its colour before and after connecting', () => {
    for (const accountIds of [[], ['vimeo:5']]) {
      const html = renderToStaticMarkup(<ChannelsPanel lang="en" data={{ networks: allNetworks, vimeo: { canConnect: true, accountIds }, channels: [], posts: [] }}
        connect={() => {}} opening={null} create={() => {}} refresh={() => {}} onRulesSaved={() => {}} />);
      const section = new DOMParser().parseFromString(html, 'text/html').getElementById('studio-vimeo')!.closest('section')!;
      expect(section.querySelector('svg')!.outerHTML).toContain('#1AB7EA');
    }
  });
});

describe('Instagram channel card', () => {
  it('shows the Instagram account ID next to the username', () => {
    const ig = { ...base, id: 'ig:17841400000000001', title: 'kitchen.daily', platform: 'instagram' as const };
    render(<ChannelsPanel lang="en" data={{ networks: allNetworks, channels: [ig], posts: [] }}
      connect={() => {}} opening={null} create={() => {}} refresh={() => {}} onRulesSaved={() => {}} />);
    const card = screen.getByRole('heading', { name: 'kitchen.daily' }).closest('li')!;
    expect(within(card).getByText('Instagram · ID 17841400000000001')).toBeVisible();
  });
});

describe('studio account actions', () => {
  const data: StudioData = { networks: allNetworks, channels: [], posts: [] };

  it.each([
    ['en', 'Sign out', 'Delete account', '/autopost/studio'],
    ['de', 'Abmelden', 'Konto löschen', '/autopost/studio?lang=de'],
    ['ru', 'Выйти', 'Удалить аккаунт', '/autopost/studio?lang=ru'],
  ] as const)('offers sign-out and account deletion in %s', async (lang, signOut, remove, back) => {
    vi.spyOn(studioApi, 'studioRequest').mockResolvedValue(data);
    render(<Studio initialLanguage={lang} />);
    const deletion = await screen.findAllByRole('link', { name: remove });
    for (const link of deletion) expect(link).toHaveAttribute('href', productDocumentPath(lang, 'delete-account'));
    const buttons = screen.getAllByRole('button', { name: signOut });
    expect(buttons.length).toBeGreaterThan(0);
    await act(async () => { fireEvent.click(buttons[0]); });
    expect(auth.signOut).toHaveBeenCalledWith({ redirectTo: '/autopost/login?callbackUrl=' + encodeURIComponent(back) });
  });

  it.each(studioLanguages)('names both actions in %s', async lang => {
    vi.spyOn(studioApi, 'studioRequest').mockResolvedValue(data);
    const { container } = render(<Studio initialLanguage={lang} />);
    await waitFor(() => expect(container.querySelector('a[href="' + productDocumentPath(lang, 'delete-account') + '"]')).not.toBeNull());
    for (const link of container.querySelectorAll('a[href="' + productDocumentPath(lang, 'delete-account') + '"]')) {
      expect(link.getAttribute('aria-label') ?? link.textContent).toMatch(/\p{L}{3}/u);
    }
    const signOut = container.querySelectorAll('button[data-action="sign-out"]');
    expect(signOut.length).toBeGreaterThan(0);
    for (const button of signOut) expect(button.getAttribute('aria-label') ?? button.textContent).toMatch(/\p{L}{3}/u);
  });
});

describe('sign-in screen terms line', () => {
  const said = {
    en: 'By continuing, you agree to the Terms and the Privacy Policy.',
    ru: 'Продолжая, вы соглашаетесь с Условиями использования и Политикой конфиденциальности.',
    de: 'Wenn du fortfährst, stimmst du den Nutzungsbedingungen und der Datenschutzerklärung zu.',
  } as Record<string, string>;

  it.each(marketLocales)('links the Terms and the Privacy Policy in %s', locale => {
    nav.query = 'callbackUrl=' + encodeURIComponent('/autopost/studio?lang=' + locale);
    render(<LoginScreen autopost />);
    const line = screen.getByTestId('autopost-login-terms');
    const links = within(line).getAllByRole('link');
    expect(links.map(link => link.getAttribute('href'))).toEqual([productDocumentPath(locale, 'terms'), productDocumentPath(locale, 'privacy')]);
    expect(line.textContent).not.toMatch(dashes);
    if (said[locale]) expect(line.textContent).toBe(said[locale]);
  });

  it('keeps the TubeForge sign-in line as it was', () => {
    render(<LoginScreen />);
    expect(screen.queryByTestId('autopost-login-terms')).toBeNull();
  });

  it.each([false, true])('shows no YouTube mark or "Powered by YouTube" next to the sign-in form (autopost %s)', autopost => {
    const { container } = render(<LoginScreen autopost={autopost} />);
    expect(container.textContent).not.toMatch(/Powered by YouTube/i);
    expect(container.querySelector('a[href="https://www.youtube.com/"]')).toBeNull();
  });
});
