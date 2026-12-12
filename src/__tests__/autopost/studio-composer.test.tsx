import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChannelsPanel } from '@/app/autopost/studio/ChannelsPanel';
import { EmptySchedule } from '@/app/autopost/studio/EmptySchedule';
import { Composer } from '@/app/autopost/studio/Composer';
import type { StudioChannel, StudioData } from '@/app/autopost/studio/studio-api';
import * as studioApi from '@/app/autopost/studio/studio-api';

const channel: StudioChannel = {
  id: 'test-yt', title: 'One Minute Kitchen', platform: 'youtube', thumbnail: null, subscribers: 0,
  accessEndsAt: null, connection: 'ok', available: true, autopostEnabled: true, pausedUntil: null, dailyCap: 2, stockCount: 0,
  scheduledCount: 2, failedCount: 0, quotaWaiting: 0, published7d: 0, nextPublishAt: null,
  lastPublishedAt: null, createdAt: '2026-11-01T10:00:00.000Z',
  rules: { slotTimes: [], weekdays: [], postsPerDay: 2, minGapMinutes: 40, timezone: 'UTC' },
};
const data: StudioData = { networks: { youtube: true, bluesky: false, threads: false, linkedin: false, pinterest: false, facebook: false, instagram: false, tiktok: false }, channels: [channel], posts: [] };

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  HTMLDialogElement.prototype.close = function() { this.open = false; };
  URL.createObjectURL = vi.fn(() => 'blob:qa-video');
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);
afterEach(() => vi.restoreAllMocks());

describe('browser publishing workspace', () => {
  it('preserves a long Instagram draft and uploads only after it fits', async () => {
    const ig = { ...channel, platform: 'instagram' as const };
    const file = new File(['video'], 'clip.mp4', { type: 'video/mp4' });
    const upload = vi.spyOn(studioApi, 'uploadStudioVideo').mockResolvedValue({ fileId: 'fixture' });
    const create = vi.spyOn(studioApi, 'studioRequest').mockResolvedValue({ post: { id: 'saved' } });
    render(<Composer lang="en" channels={[ig]} initial={{ file, channelId: ig.id }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'x'.repeat(100) } });
    const description = screen.getByRole('textbox', { name: /Description/ });
    const submit = screen.getByRole('button', { name: 'Schedule video' });
    fireEvent.change(description, { target: { value: 'v'.repeat(2099) } });
    fireEvent.click(screen.getByRole('checkbox'));
    expect(submit).toBeDisabled();
    expect(upload).not.toHaveBeenCalled();
    fireEvent.change(description, { target: { value: 'v'.repeat(2098) } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(submit);
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(JSON.parse(String(create.mock.calls[0][1]?.body))).toMatchObject({ title: 'x'.repeat(100), description: 'v'.repeat(2098) });
  });

  it.each(['instagram', 'tiktok'] as const)('counts the exact %s caption before uploading', async platform => {
    const selected = { ...channel, platform };
    vi.spyOn(studioApi, 'studioRequest').mockResolvedValue({ creator: { creator_nickname: 'Demo', privacy_level_options: ['SELF_ONLY'], max_video_post_duration_sec: 60 } });
    render(<Composer lang="en" channels={[selected]} initial={{ channelId: selected.id }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    if (platform === 'tiktok') await screen.findByRole('option', { name: 'Only me' });
    const title = screen.getByLabelText('Title');
    const description = screen.getByRole('textbox', { name: /Description/ });
    const count = document.getElementById('studio-caption-count')!;
    fireEvent.change(title, { target: { value: ' X ' } });
    fireEvent.change(description, { target: { value: 'a'.repeat(2195) + '😀' } });
    expect(count).toHaveTextContent('2200 / 2200');
    expect(description).not.toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(title, { target: { value: 'XY' } });
    expect(count).toHaveTextContent('2201 / 2200');
    expect(description).toHaveAttribute('aria-invalid', 'true');
    expect(description).toHaveValue('a'.repeat(2195) + '😀');
    fireEvent.change(description, { target: { value: ' ' } });
    expect(count).toHaveTextContent('2 / 2200');
  });

  it('counts Bluesky graphemes, keeps videos within 300 MB and asks to confirm a public post', async () => {
    const bluesky = { ...channel, id: 'bsky-1', platform: 'bluesky' as const };
    const upload = vi.spyOn(studioApi, 'uploadStudioVideo').mockResolvedValue({ fileId: 'fixture' });
    const create = vi.spyOn(studioApi, 'studioRequest').mockResolvedValue({ post: { id: 'saved' } });
    const large = new File(['v'], 'big.mp4', { type: 'video/mp4' });
    Object.defineProperty(large, 'size', { value: 300_000_001 });
    render(<Composer lang="ru" channels={[bluesky]} initial={{ file: large, channelId: bluesky.id }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    const count = document.getElementById('studio-caption-count')!;
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Т' } });
    // A flag and an emoji with a skin tone count as one character each on Bluesky.
    fireEvent.change(screen.getByRole('textbox', { name: /Описание/ }), { target: { value: '🇰🇿👍🏽' + 'a'.repeat(295) } });
    expect(count).toHaveTextContent('300 / 300');
    expect(screen.getByText('Подтверждаю, что пост с этим видео будет опубликован в открытом доступе в выбранном аккаунте Bluesky.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox'));
    const submit = screen.getByRole('button', { name: /Запланировать/ });
    fireEvent.click(submit);
    expect(screen.getAllByText('Bluesky принимает видео до 300 МБ и до 10 минут.').length).toBeGreaterThan(0);
    expect(upload).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('counts Threads characters to 500, takes MP4 and MOV up to 1 GB and asks to confirm a public post', async () => {
    const threads = { ...channel, id: 'threads:31', title: '@demo', platform: 'threads' as const };
    const upload = vi.spyOn(studioApi, 'uploadStudioVideo').mockResolvedValue({ fileId: 'fixture' });
    const create = vi.spyOn(studioApi, 'studioRequest').mockResolvedValue({ post: { id: 'saved' } });
    const webm = new File(['v'], 'clip.webm', { type: 'video/webm' });
    render(<Composer lang="ru" channels={[threads]} initial={{ file: webm, channelId: threads.id }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    const count = document.getElementById('studio-caption-count')!;
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Т' } });
    // Threads counts code points: an emoji is one character, not two UTF-16 units.
    fireEvent.change(screen.getByRole('textbox', { name: /Описание/ }), { target: { value: '😀'.repeat(497) } });
    expect(count).toHaveTextContent('500 / 500');
    expect(screen.getByText('Подтверждаю, что пост с этим видео будет опубликован в открытом доступе в выбранном профиле Threads.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Запланировать/ }));
    expect(screen.getAllByText('Threads принимает видео MP4 и MOV до 1 ГБ и до 5 минут.').length).toBeGreaterThan(0);
    expect(upload).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('names the Threads video formats under the file picker once a Threads channel is chosen', () => {
    const threads = { ...channel, id: 'threads:31', title: '@demo', platform: 'threads' as const };
    render(<Composer lang="en" channels={[threads]} initial={{ channelId: threads.id }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('Threads accepts MP4 and MOV videos up to 1 GB and 5 minutes long.')).toBeInTheDocument();
    expect(screen.queryByText('MP4, MOV or WebM, up to 2 GB')).toBeNull();
    expect(document.querySelector('input[data-field="video"]')?.getAttribute('accept')).toBe('video/mp4,video/quicktime,.mp4,.mov');
  });

  it('counts LinkedIn characters to 3000, takes MP4 from 75 KB to 500 MB and asks to confirm a public post', async () => {
    const linkedin = { ...channel, id: 'urn:li:person:abc', title: 'Alex Doe', platform: 'linkedin' as const };
    const upload = vi.spyOn(studioApi, 'uploadStudioVideo').mockResolvedValue({ fileId: 'fixture' });
    const create = vi.spyOn(studioApi, 'studioRequest').mockResolvedValue({ post: { id: 'saved' } });
    const mov = new File([new Uint8Array(80_000)], 'clip.mov', { type: 'video/quicktime' });
    render(<Composer lang="ru" channels={[linkedin]} initial={{ file: mov, channelId: linkedin.id }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    const count = document.getElementById('studio-caption-count')!;
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Т' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Описание/ }), { target: { value: '😀'.repeat(2997) } });
    expect(count).toHaveTextContent('3000 / 3000');
    expect(screen.getByText('Подтверждаю, что пост с этим видео будет опубликован в открытом доступе в моём профиле LinkedIn.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Запланировать/ }));
    expect(screen.getAllByText('LinkedIn принимает видео MP4 от 75 КБ до 500 МБ и от 3 секунд до 30 минут.').length).toBeGreaterThan(0);
    expect(upload).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('posts to Pinterest only on a chosen public board, counts the description to 500 and says Pins stay private in trial', async () => {
    const pin = { ...channel, id: 'pinterest:42', title: 'demo', platform: 'pinterest' as const };
    vi.spyOn(studioApi, 'uploadStudioVideo').mockResolvedValue({ fileId: 'fixture' });
    const request = vi.spyOn(studioApi, 'studioRequest').mockImplementation(async (path = '') =>
      path.startsWith('/pinterest/boards') ? { boards: [{ id: '8', name: 'Trips', privacy: 'PUBLIC' }, { id: '9', name: 'Food', privacy: 'PUBLIC' }], nextBookmark: null }
        : { post: { id: 'saved' } });
    const file = new File(['video'], 'clip.mp4', { type: 'video/mp4' });
    const scheduled = vi.fn();
    render(<Composer lang="en" channels={[pin]} initial={{ file, channelId: pin.id }} onScheduled={scheduled} onClose={vi.fn()} />);
    expect(screen.getByText('Pinterest access is still in trial: only you can see the Pins you publish until Pinterest approves full access.')).toBeInTheDocument();
    expect(document.querySelector('input[data-field="video"]')?.getAttribute('accept')).toBe('video/mp4,video/quicktime,.mp4,.mov');
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Pasta' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Description/ }), { target: { value: 'a'.repeat(500) } });
    expect(document.getElementById('studio-caption-count')).toHaveTextContent('500 / 500');
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Schedule/ }));
    expect(request.mock.calls.some(([path]) => path === '')).toBe(false);
    fireEvent.change(await screen.findByRole('combobox', { name: 'Board' }), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: /Schedule/ }));
    await waitFor(() => expect(scheduled).toHaveBeenCalled());
    const body = JSON.parse(String(request.mock.calls.find(([path]) => path === '')![1]!.body));
    expect(body).toMatchObject({ channelId: 'pinterest:42', pinterestBoardId: '9', visibility: 'public', title: 'Pasta' });
  });

  it('drops the Pinterest trial line once Pinterest grants Standard access', () => {
    const pin = { ...channel, id: 'pinterest:42', title: 'demo', platform: 'pinterest' as const };
    vi.spyOn(studioApi, 'studioRequest').mockResolvedValue({ boards: [], nextBookmark: null });
    render(<Composer lang="ru" channels={[pin]} pinterestTrial={false} initial={{ channelId: pin.id }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('Pinterest принимает видео MP4 и MOV от 4 секунд до 15 минут.')).toBeInTheDocument();
    expect(screen.queryByText(/пробном доступе/)).toBeNull();
  });

  it('names the LinkedIn video limits under the file picker and offers MP4 only', () => {
    const linkedin = { ...channel, id: 'urn:li:person:abc', title: 'Alex Doe', platform: 'linkedin' as const };
    render(<Composer lang="en" channels={[linkedin]} initial={{ channelId: linkedin.id }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('LinkedIn accepts MP4 videos from 75 KB to 500 MB and from 3 seconds to 30 minutes long.')).toBeInTheDocument();
    expect(document.querySelector('input[data-field="video"]')?.getAttribute('accept')).toBe('video/mp4,.mp4');
  });

  it('keeps a video and its settings available to retry when storage is temporarily full', async () => {
    const file = new File(['fixture'], 'coast.mp4', { type: 'video/mp4' });
    const upload = vi.spyOn(studioApi, 'uploadStudioVideo')
      .mockRejectedValueOnce(new studioApi.StudioError('storage_full', 'fixture'))
      .mockResolvedValueOnce({ fileId: 'retried-file' });
    const create = vi.spyOn(studioApi, 'studioRequest').mockResolvedValue({ post: { id: 'saved' } });
    const onScheduled = vi.fn();
    render(<Composer lang="en" channels={[channel]} initial={{ file, channelId: channel.id }} onScheduled={onScheduled} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Coast' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Visibility' }), { target: { value: 'private' } });
    fireEvent.change(screen.getByRole('combobox', { name: /made for kids/ }), { target: { value: 'no' } });
    fireEvent.click(screen.getByRole('checkbox'));
    const submit = screen.getByRole('button', { name: 'Schedule video' });
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('Not enough space on the server');
    expect(screen.getByLabelText('Title')).toHaveValue('Coast');
    expect(create).not.toHaveBeenCalled();
    fireEvent.click(submit);
    await waitFor(() => expect(onScheduled).toHaveBeenCalledWith({ id: 'saved' }));
    expect(upload.mock.calls.map(call => call[0])).toEqual([file, file]);
  });
  it('requires the creator to choose visibility and the commercial label before confirming a TikTok post', async () => {
    const account = { ...channel, platform: 'tiktok' as const };
    const creator = { creator_nickname: 'Demo creator', privacy_level_options: ['SELF_ONLY', 'FOLLOWER_OF_CREATOR', 'MUTUAL_FOLLOW_FRIENDS'],
      comment_disabled: true, duet_disabled: false, stitch_disabled: false, max_video_post_duration_sec: 60 };
    const request = vi.spyOn(studioApi, 'studioRequest').mockResolvedValueOnce({ creator }).mockResolvedValue({ post: { id: 'posted' } });
    vi.spyOn(studioApi, 'uploadStudioVideo').mockResolvedValue({ fileId: 'test-video' });
    render(<Composer lang="en" channels={[account]} initial={{ channelId: account.id, file: new File(['fixture'], 'clip.mp4') }} onClose={vi.fn()} onScheduled={vi.fn()} />);
    const visibility = await screen.findByRole('combobox', { name: 'Visibility' });
    const video = screen.getByLabelText('Video preview', { selector: 'video' });
    Object.defineProperty(video, 'duration', { configurable: true, value: 6 });
    fireEvent.loadedMetadata(video);
    expect(visibility).toHaveValue('');
    expect(screen.getByLabelText('Allow comments')).toBeDisabled();
    expect(screen.queryByLabelText(/Branded content/)).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /I confirm/i })).toBeNull();
    const declaration = screen.getByTestId('tiktok-declaration');
    expect(declaration).toHaveTextContent("By posting, you agree to TikTok's Music Usage Confirmation.");
    fireEvent.click(screen.getByRole('switch', { name: /Content disclosure setting/ }));
    const paid = screen.getByLabelText(/^Branded content/);
    for (const option of ['SELF_ONLY', 'FOLLOWER_OF_CREATOR']) {
      fireEvent.change(visibility, { target: { value: option } });
      expect(paid).toBeDisabled();
    }
    const submit = screen.getByRole('button', { name: 'Schedule video' });
    fireEvent.change(visibility, { target: { value: 'MUTUAL_FOLLOW_FRIENDS' } });
    expect(screen.getAllByText('You need to indicate if your content promotes yourself, a third party, or both.')[0]).toBeVisible();
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/^Your brand/));
    expect(screen.getByText("Your video will be labeled as 'Promotional content'.")).toBeVisible();
    fireEvent.click(paid);
    expect(screen.getByRole('option', { name: 'Only me' })).toBeDisabled();
    expect(screen.getByRole('option', { name: 'Only me' })).toHaveAttribute('title', 'Branded content visibility cannot be set to private.');
    expect(screen.getByText("Your video will be labeled as 'Paid partnership'.")).toBeVisible();
    expect(declaration).toHaveTextContent("By posting, you agree to TikTok's Branded Content Policy and Music Usage Confirmation.");
    expect(screen.getByRole('link', { name: 'Branded Content Policy' })).toHaveAttribute('href', 'https://www.tiktok.com/legal/page/global/bc-policy/en');
    expect(screen.getByRole('link', { name: 'Music Usage Confirmation' })).toHaveAttribute('href', 'https://www.tiktok.com/legal/page/global/music-usage-confirmation/en');
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    const payload = JSON.parse(String(request.mock.calls[1][1]?.body));
    expect(payload.tikTokOptions).toEqual({ privacyLevel: 'MUTUAL_FOLLOW_FRIENDS', allowComments: false, allowDuet: false, allowStitch: false, brandOrganic: true, brandedContent: true, consent: true });
  });
  it('shows a replacement channel photo after the previous URL failed', () => {
    const props = { refresh:vi.fn(), onRulesSaved:vi.fn(), lang:'en' as const, create:vi.fn(), connect:vi.fn(), opening:null };
    const panel = (thumbnail:string | null) => <ChannelsPanel {...props} data={{...data, channels:[{...channel, thumbnail}]}} />;
    const {container, rerender} = render(panel('https://example.invalid/old.png'));
    const image = () => container.querySelector<HTMLImageElement>('img[referrerpolicy="no-referrer"]');
    fireEvent.error(image()!);
    expect(image()).not.toBeVisible();
    rerender(panel('https://example.invalid/new.png'));
    expect(image()).toBeVisible();
    expect(image()).toHaveAttribute('src','https://example.invalid/new.png');
    rerender(panel(null));
    expect(image()).toBeNull();
    expect(screen.getByText('OM')).toBeVisible();
  });
  it('offers only approved networks and opens the channel-specific composer', () => {
    const create = vi.fn(); const connect = vi.fn();
    render(<ChannelsPanel refresh={vi.fn()} onRulesSaved={vi.fn()} lang="en" data={data} create={create} connect={connect} opening={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add video' }));
    expect(create).toHaveBeenCalledWith(channel.id);
    expect(screen.getByText('Connected channels · 1')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'YouTube, Add another' }));
    expect(connect).toHaveBeenCalledWith('youtube');
    expect(screen.queryByRole('button', { name: 'Connect TikTok' })).toBeNull();
  });
  it('connects LinkedIn as a studio channel and reconnects a profile whose token has lapsed', () => {
    const connect = vi.fn();
    const create = vi.fn();
    const props = { refresh: vi.fn(), connect, onRulesSaved: vi.fn(), lang: 'en' as const, create, opening: null };
    const networks = { ...data.networks!, linkedin: true };
    const { rerender } = render(<ChannelsPanel {...props} data={{ ...data, networks: { ...networks, linkedin: false, pinterest: false } }} />);
    expect(screen.queryByRole('button', { name: 'Connect LinkedIn' })).toBeNull();
    rerender(<ChannelsPanel {...props} data={{ ...data, networks }} />);
    expect(screen.getByText('Video posts on your LinkedIn profile.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Connect LinkedIn' }));
    expect(connect).toHaveBeenLastCalledWith('linkedin');
    const profile = { ...channel, id: 'urn:li:person:abc', title: 'Alex Doe', platform: 'linkedin' as const };
    rerender(<ChannelsPanel {...props} data={{ ...data, networks, channels: [profile, { ...profile, id: 'urn:li:person:old', title: 'Old', connection: 'lost' }] }} />);
    expect(screen.getByText('Alex Doe')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Add video' }));
    expect(create).toHaveBeenCalledWith('urn:li:person:abc');
    expect(screen.getByText('Reconnect required')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
    expect(connect).toHaveBeenLastCalledWith('linkedin');
    expect(screen.queryByRole('region', { name: 'LinkedIn' })).toBeNull();
  });
  it('shows Pinterest only to testers, with the trial note, and offers Add video on its channel', () => {
    const connect = vi.fn();
    const create = vi.fn();
    const props = { refresh: vi.fn(), connect, onRulesSaved: vi.fn(), lang: 'en' as const, create, opening: null };
    const networks = { ...data.networks!, pinterest: true };
    const { rerender } = render(<ChannelsPanel {...props} data={{ ...data, networks: { ...networks, pinterest: false } }} />);
    expect(screen.queryByText('Pinterest')).toBeNull();
    rerender(<ChannelsPanel {...props} data={{ ...data, networks, pinterestTrial: true }} />);
    expect(screen.getByText('Video Pins on your public boards.')).toBeVisible();
    expect(screen.getByText('While Pinterest access is in trial, only you can see your Pins.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Connect Pinterest' }));
    expect(connect).toHaveBeenLastCalledWith('pinterest');
    const profile = { ...channel, id: 'pinterest:42', title: 'demo', platform: 'pinterest' as const };
    rerender(<ChannelsPanel {...props} data={{ ...data, networks, pinterestTrial: false, channels: [profile] }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add video' }));
    expect(create).toHaveBeenCalledWith('pinterest:42');
    expect(screen.queryByText('While Pinterest access is in trial, only you can see your Pins.')).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Include secret boards' })).toBeNull();
  });
  it('shows test-only Mastodon access and lets a former tester disconnect', async () => {
    const refresh = vi.fn();
    const connect = vi.fn();
    let attempts = 0;
    // The panel also asks for the name of the account. That request fails here, so the number stays in the list.
    const request = vi.spyOn(studioApi, 'studioRequest').mockImplementation(async (path = '') => {
      if (path !== '/mastodon/disconnect' || attempts++ === 0) throw new Error('provider unavailable');
      return {};
    });
    const answerYes = () => fireEvent.click(within(screen.getByRole('alertdialog')).getAllByRole('button')[1]);
    const props = { refresh, connect, onRulesSaved: vi.fn(), lang: 'ru' as const, create: vi.fn(), opening: null };
    const { rerender } = render(<ChannelsPanel {...props} data={data} />);
    expect(screen.queryByRole('heading', {name:'Mastodon'})).toBeNull();
    rerender(<ChannelsPanel {...props} data={{ ...data, mastodon: { canConnect:true, accountIds:[] } }} />);
    const panel = within(screen.getByRole('region', {name:'Mastodon'}));
    fireEvent.click(panel.getByRole('button',{name:'Подключить'}));
    expect(connect).toHaveBeenCalledWith('mastodon');
    rerender(<ChannelsPanel {...props} data={{ ...data, mastodon: { canConnect:false, accountIds:['mastodon.social:42'] } }} />);
    expect(panel.queryByRole('button',{name:'Подключить'})).toBeNull();
    const remove = panel.getByRole('button',{name:'Отключить mastodon.social:42'});
    fireEvent.click(remove);
    answerYes();
    expect(await panel.findByRole('alert')).toBeVisible();
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(remove);
    answerYes();
    await waitFor(()=>expect(refresh).toHaveBeenCalledTimes(1));
    const sent = request.mock.calls.filter(call => call[0] === '/mastodon/disconnect');
    expect(sent).toHaveLength(2);
    expect(sent[1][1]?.body).toBe(JSON.stringify({accountId:'mastodon.social:42'}));
  });
  it('distinguishes first connections from adding a second channel and leaves unavailable networks inactive', () => {
    const connect = vi.fn();
    const second = { ...channel, id: 'test-yt-2', title: 'Scenic Routes' };
    const lost = { ...channel, id: 'test-yt-3', title: 'Old channel', connection: 'lost' as const };
    render(<ChannelsPanel refresh={vi.fn()} onRulesSaved={vi.fn()} lang="en" data={{ ...data, channels: [channel, second, lost],
      networks: { youtube: true, bluesky: false, threads: false, linkedin: false, pinterest: false, facebook: false, instagram: true, tiktok: false } }} create={vi.fn()} connect={connect} opening={null} />);
    expect(screen.getByText('Connected channels · 2')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Connect Instagram' }));
    expect(connect).toHaveBeenCalledWith('instagram');
    expect(screen.queryByRole('button', { name: /TikTok/ })).toBeNull();
  });
  it('gives an empty account a first connection action', () => {
    render(<ChannelsPanel refresh={vi.fn()} onRulesSaved={vi.fn()} lang="ru" data={{ ...data, channels: [] }} create={vi.fn()} connect={vi.fn()} opening="youtube" />);
    expect(screen.getByRole('heading', { name: 'Подключите первый канал' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Открываем YouTube' })).toBeDisabled();
    expect(screen.queryByRole('heading', { name: 'Мои каналы' })).toBeNull();
  });
  it('opens a draft for a single valid video and explains a rejected selection', () => {
    const create = vi.fn();
    render(<EmptySchedule lang="en" create={create} />);
    const picker = screen.getByLabelText('Choose video');
    fireEvent.change(picker, { target: { files: [new File(['text'], 'a.txt')] } });
    expect(screen.getByRole('alert')).toBeVisible();
    expect(create).not.toHaveBeenCalled();
    const video = new File(['video'], 'lake.mp4', { type: 'video/mp4' });
    fireEvent.change(picker, { target: { files: [video] } });
    expect(create).toHaveBeenCalledWith(video);
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('prepares the selected channel, file and calendar day but still needs explicit publishing settings', () => {
    const file = new File(['media'], 'a short walk.mp4', { type: 'video/mp4' });
    render(<Composer lang="en" channels={[channel]} initial={{ channelId: channel.id, file, day: '2026-12-03' }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'Channel' })).toHaveValue(channel.id);
    expect(screen.getByLabelText('Publish date')).toHaveValue('2026-12-03');
    // The file name never becomes the title: what is published is only what the creator typed.
    expect(screen.getByLabelText('Title')).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Visibility' })).toHaveValue('');
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Schedule video' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Walk by the lake' } });
    expect(within(screen.getByRole('figure')).getByText('Walk by the lake')).toBeVisible();
    expect(within(screen.getByRole('figure')).getByText(channel.title)).toBeVisible();
  });
  it('points to the first missing requirement and keeps manual time when switching modes', () => {
    HTMLElement.prototype.scrollIntoView = vi.fn();
    render(<Composer lang="en" channels={[channel]} initial={{
      file: new File(['video'], 'short.mp4'), channelId: channel.id, day: '2027-01-04',
    }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Title' }));
    expect(screen.getByLabelText('Title')).toHaveFocus();
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Short' } });
    fireEvent.click(screen.getByRole('button', { name: 'Visibility' }));
    expect(screen.getByRole('combobox', { name: 'Visibility' })).toHaveFocus();
    fireEvent.change(screen.getByLabelText('Visibility'), { target: { value: 'private' } });
    fireEvent.change(screen.getByRole('combobox', { name: /made for kids/ }), { target: { value: 'no' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish time' }));
    expect(screen.getByLabelText('Publish time')).toHaveFocus();
    fireEvent.change(screen.getByLabelText('Publish time'), { target: { value: '12:45' } });
    const mode = screen.getByRole('combobox', { name: 'Publishing time' });
    fireEvent.change(mode, { target: { value: 'auto' } });
    fireEvent.change(mode, { target: { value: 'manual' } });
    expect(screen.getByLabelText('Publish time')).toHaveValue('12:45');
    fireEvent.click(screen.getByRole('button', { name: 'Publishing confirmation' }));
    expect(screen.getByRole('checkbox')).toHaveFocus();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('button', { name: 'Schedule video' })).toBeEnabled();
  });

  it('retains an edited draft on Escape until its owner explicitly discards it', () => {
    const close = vi.fn();
    render(<Composer lang="en" channels={[channel]} initial={{}} onScheduled={vi.fn()} onClose={close} />);
    const editor = screen.getByRole('dialog', { name: 'New video' });
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'First draft' } });
    fireEvent(editor, new Event('cancel', { bubbles: false, cancelable: true }));
    const warning = screen.getByRole('dialog', { name: 'Discard this draft?' });
    fireEvent.click(within(warning).getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByLabelText('Title')).toHaveValue('First draft');
    expect(close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));
    expect(close).toHaveBeenCalledOnce();
  });

  it('closes an untouched editor without prompting', () => {
    const close = vi.fn();
    render(<Composer lang="en" channels={[channel]} initial={{ channelId: channel.id }} onScheduled={vi.fn()} onClose={close} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(close).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog', { name: 'Discard this draft?' })).toBeNull();
  });
});
