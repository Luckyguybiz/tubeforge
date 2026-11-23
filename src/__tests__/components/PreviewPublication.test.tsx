import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PreviewPublication } from '@/views/Preview/PreviewPublication';
import * as studio from '@/app/autopost/studio/studio-api';
import en from '@/locales/en.json';
const t = (key: string) => en[key as keyof typeof en] ?? key;
vi.mock('@/stores/useLocaleStore', () => ({
  useLocaleStore: (select: (state: { t: (k: string) => string }) => unknown) =>
    select({ t: (key) => t(key) }),
}));
const scenes = [
  { id: 'first', label: 'Intro', videoUrl: 'https://v3b.fal.media/intro.mp4', status: 'READY' },
  { id: 'second', label: 'Ending', videoUrl: 'https://v3b.fal.media/outro.mp4', status: 'READY' },
];
const base = {
  id: 'job1',
  channelId: 'ch2',
  title: 'Ending',
  status: 'scheduled',
  youtubeUrl: null,
};
let client: QueryClient;
beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.restoreAllMocks();
});
function mount(onPublished = vi.fn(), available = scenes) {
  render(
    <QueryClientProvider client={client}>
      <PreviewPublication
        projectId="project1"
        userId="owner"
        scenes={available}
        channels={[
          { id: 'ch1', title: 'First account' },
          { id: 'ch2', title: 'Selected account' },
        ]}
        ready
        onPublished={onPublished}
      />
    </QueryClientProvider>,
  );
  return onPublished;
}
describe('project preview publishing', () => {
  it('waits for explicit scene, channel, audience and consent, then shows the real queue state', async () => {
    const send = vi
      .spyOn(studio, 'studioRequest')
      .mockImplementation(async (_path, init) =>
        init?.method === 'POST' ? { post: base } : { post: null },
      );
    const published = mount();
    const choose = await screen.findByLabelText(/Scene to publish/);
    expect(screen.getByRole('button', { name: 'Publish to YouTube' })).toBeDisabled();
    fireEvent.change(choose, { target: { value: 'second' } });
    fireEvent.change(screen.getByLabelText('YouTube channel'), { target: { value: 'ch2' } });
    fireEvent.change(screen.getByLabelText('Is this video made for children?'), {
      target: { value: 'no' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: /I confirm/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Publish to YouTube' }));
    expect(await screen.findByText('In the publishing queue')).toBeVisible();
    const call = send.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({
      projectId: 'project1',
      sceneId: 'second',
      expectedVideoUrl: scenes[1].videoUrl,
      channelId: 'ch2',
      visibility: 'private',
      madeForKids: false,
      publishAt: 'now',
      confirmed: true,
    });
    expect(published).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'View on YouTube' })).toBeNull();
  });
  it.each(['processing', 'failed', 'cancelled'])(
    'reopens %s without announcing publication',
    async (status) => {
      vi.spyOn(studio, 'studioRequest').mockResolvedValue({ post: { ...base, status } });
      const done = mount();
      await screen.findByText(t('preview.send.' + status));
      expect(done).not.toHaveBeenCalled();
      expect(screen.queryByRole('link', { name: 'View on YouTube' })).toBeNull();
    },
  );
  it('restores a confirmed watch page on a later visit', async () => {
    const url = 'https://www.youtube.com/watch?v=AbcDef12345';
    vi.spyOn(studio, 'studioRequest').mockResolvedValue({
      post: { ...base, status: 'published', youtubeUrl: url, publishedAt: '2026-11-23T09:00:00Z' },
    });
    const done = mount();
    expect(await screen.findByRole('link', { name: 'View on YouTube' })).toHaveAttribute(
      'href',
      url,
    );
    await waitFor(() => expect(done).toHaveBeenCalledOnce());
  });
});
