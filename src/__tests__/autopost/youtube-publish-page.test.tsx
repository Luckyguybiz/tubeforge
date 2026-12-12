import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublishPage } from '@/views/Publish/PublishPage';
import en from '@/locales/en.json';
import ru from '@/locales/ru.json';
import es from '@/locales/es.json';
import kk from '@/locales/kk.json';

const api = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock('next-auth/react', () => ({ signIn: vi.fn() }));
vi.mock('@/stores/useLocaleStore', () => ({
  useLocaleStore: (select: (state: { t: (key: string) => string }) => unknown) =>
    select({ t: key => en[key as keyof typeof en] ?? key }),
}));
vi.mock('@/lib/trpc', () => ({
  trpc: {
    user: { getProfile: { useQuery: () => ({
      isLoading: false, refetch: vi.fn(),
      data: { channels: [{ id: 'UCdemoAAAAAAAAAAAAAAAAAA', title: 'Demo channel', thumbnail: null, subscribers: 3 }], hasYouTubeScopes: true },
    }) } },
    youtube: { getChannels: { useQuery: () => ({ refetch: vi.fn() }) } },
    uploadJobs: { create: { useMutation: () => ({ mutateAsync: api.create }) } },
  },
}));

const NOTICE_KEYS = ['publish.terms.lead', 'publish.terms.tos', 'publish.terms.including', 'publish.terms.guidelines', 'publish.terms.rest'];

async function fillAndPublish(kids: boolean | null) {
  render(<PublishPage />);
  fireEvent.change(screen.getByPlaceholderText('https://cdn.example.com/video.mp4'), { target: { value: 'https://cdn.example.com/v.mp4' } });
  fireEvent.change(screen.getByPlaceholderText(en['publish.titlePlaceholder' as keyof typeof en] as string), { target: { value: 'A video' } });
  if (kids !== null) {
    const box = screen.getByRole('checkbox', { name: /Made for kids/ });
    if ((box as HTMLInputElement).checked !== kids) fireEvent.click(box);
  }
  fireEvent.click(screen.getByRole('checkbox', { name: /YouTube Terms of Service/ }));
  fireEvent.click(screen.getByRole('button', { name: /Publish now/ }));
  await waitFor(() => expect(api.create).toHaveBeenCalledOnce());
  return api.create.mock.calls[0][0] as Record<string, unknown>;
}

describe('TubeForge /publish and YouTube API Services Terms 9.1', () => {
  beforeEach(() => { api.create.mockResolvedValue({ jobId: 'job-1234567890' }); });
  afterEach(() => { vi.clearAllMocks(); });

  it('shows the upload notice with both YouTube links next to the Publish button', () => {
    render(<PublishPage />);
    const box = screen.getByRole('checkbox', { name: /YouTube Terms of Service/ });
    const label = box.closest('label')!;
    expect(label.textContent).toContain('YouTube Community Guidelines');
    expect(label.textContent).toMatch(/copyright or privacy/);
    expect(screen.getByRole('link', { name: 'YouTube Terms of Service' })).toHaveAttribute('href', 'https://www.youtube.com/t/terms');
    expect(screen.getByRole('link', { name: 'YouTube Community Guidelines' }))
      .toHaveAttribute('href', 'https://www.youtube.com/howyoutubeworks/policies/community-guidelines/');
  });

  it.each([['en', en], ['ru', ru], ['es', es], ['kk', kk]])('has the notice in %s without long dashes', (_lang, dict) => {
    for (const key of NOTICE_KEYS) {
      const value = (dict as Record<string, string>)[key];
      expect(value, key).toBeTruthy();
      expect(value).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it('keeps "not made for kids" as the default and sends it to the upload job', async () => {
    expect(await fillAndPublish(null)).toMatchObject({ channelId: 'UCdemoAAAAAAAAAAAAAAAAAA', madeForKids: false });
  });

  it('sends "made for kids" when the person ticks it', async () => {
    expect(await fillAndPublish(true)).toMatchObject({ madeForKids: true });
  });
});
