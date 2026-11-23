import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsPage } from '@/views/Settings/SettingsPage';
import en from '@/locales/en.json';

const api = vi.hoisted(() => ({
  signIn: vi.fn(), sync: vi.fn(), refreshProfile: vi.fn(), disconnect: vi.fn(),
  channels: [{ id: 'demo', title: 'Demo channel', subscribers: 3 }],
  granted: true,
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }), signIn: api.signIn }));
vi.mock('@/stores/useLocaleStore', () => ({
  useLocaleStore: (select: (state: { t: (key: string) => string }) => unknown) =>
    select({ t: key => en[key as keyof typeof en] ?? key }),
}));
vi.mock('@/lib/trpc', () => ({
  trpc: {
    user: {
      getProfile: { useQuery: () => ({
        data: { channels: api.channels, hasYouTubeScopes: api.granted }, refetch: api.refreshProfile,
      }) },
      updateProfile: { useMutation: () => ({}) },
    },
    youtube: {
      getChannels: { useQuery: () => ({ refetch: api.sync }) },
      disconnectChannel: { useMutation: () => ({ mutate: api.disconnect }) },
    },
  },
}));

describe('YouTube permissions in Settings', () => {
  beforeEach(() => {
    window.location.hash = '#channels';
    api.channels = [{ id: 'demo', title: 'Demo channel', subscribers: 3 }];
    api.granted = true;
    api.sync.mockResolvedValue({ data: [] });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

  it('opens Google consent for a connected account without syncing or disconnecting', async () => {
    render(<SettingsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reconnect Google Account' }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/YouTube Analytics/i));
    expect(api.signIn).toHaveBeenCalledWith('google', { callbackUrl: '/settings#channels' });
    expect(api.sync).not.toHaveBeenCalled();
    expect(api.disconnect).not.toHaveBeenCalled();
  });

  it('keeps the channel when the user cancels', async () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    render(<SettingsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reconnect Google Account' }));
    expect(screen.getByText('Demo channel')).toBeVisible();
    expect(api.signIn).not.toHaveBeenCalled();
    expect(api.disconnect).not.toHaveBeenCalled();
  });

  it('keeps refresh independent of authorization', async () => {
    render(<SettingsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Refresh channels' }));
    await waitFor(() => expect(api.refreshProfile).toHaveBeenCalledOnce());
    expect(api.sync).toHaveBeenCalledOnce();
    expect(window.confirm).not.toHaveBeenCalled();
    expect(api.signIn).not.toHaveBeenCalled();
  });

  it('uses the consent flow for a previously saved channel with missing scopes', async () => {
    api.granted = false;
    render(<SettingsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reconnect Google Account' }));
    expect(api.signIn).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Refresh channels' })).toBeNull();
  });

  it('connects the first channel when there is no grant', async () => {
    api.granted = false;
    api.channels = [];
    render(<SettingsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect channel' }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/YouTube Analytics/i));
    expect(api.signIn).toHaveBeenCalledOnce();
  });

  it('offers another consent attempt if a grant yielded no channels', async () => {
    api.channels = [];
    render(<SettingsPage />);
    expect(await screen.findByRole('button', { name: 'Sync from YouTube' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect Google Account' }));
    expect(api.signIn).toHaveBeenCalledOnce();
  });
});
