import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { YouTubeAttribution } from '@/components/YouTubeAttribution';

describe('YouTubeAttribution (Branding Guidelines: the mark links back to YouTube)', () => {
  it('links the YouTube mark to youtube.com by default', () => {
    render(<YouTubeAttribution />);
    const link = screen.getByRole('link', { name: 'YouTube' });
    expect(link).toHaveAttribute('href', 'https://www.youtube.com/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.querySelector('svg')).not.toBeNull();
    expect(screen.getByText('Data from YouTube')).toBeVisible();
  });

  it('links to the channel on YouTube when the channel is known', () => {
    render(<YouTubeAttribution channelId="UCdemoAAAAAAAAAAAAAAAAAA" />);
    expect(screen.getByRole('link', { name: 'YouTube' })).toHaveAttribute('href', 'https://www.youtube.com/channel/UCdemoAAAAAAAAAAAAAAAAAA');
  });

  it('ignores a value that is not a channel id', () => {
    render(<YouTubeAttribution channelId="../../evil" />);
    expect(screen.getByRole('link', { name: 'YouTube' })).toHaveAttribute('href', 'https://www.youtube.com/');
  });
});
