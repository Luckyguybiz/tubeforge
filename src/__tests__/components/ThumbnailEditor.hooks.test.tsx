import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';

/**
 * The editor left early (AI step, project loading, load error) before some of its hooks. When the step or the
 * loading state changed, React saw a different number of hooks and replaced the screen with the error view:
 * on the live site a click on the AI button showed "could not render the component".
 */

const query: { isLoading: boolean; error: { message: string } | null; data: unknown; refetch: () => void } = {
  isLoading: false, error: null, data: undefined, refetch: () => {},
};

vi.mock('@/lib/trpc', () => ({
  trpc: {
    project: {
      getById: { useQuery: () => query },
      update: { useMutation: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }) },
    },
  },
}));
vi.mock('@/hooks/useCanvasKeyboard', () => ({ useCanvasKeyboard: () => {} }));
vi.mock('@/hooks/useUndoHint', () => ({ useUndoHint: () => {} }));
vi.mock('@/hooks/useCollaboration', () => ({ useCollaboration: () => {}, useCollaborationCursor: () => {} }));
vi.mock('@/views/Thumbnails/AIGenerator', () => ({ AIGeneratorView: () => <div data-testid="ai-view" /> }));
vi.mock('@/views/Thumbnails/ToolBar', () => ({ ToolBar: () => <div data-testid="toolbar" /> }));
vi.mock('@/views/Thumbnails/PropertiesPanel', () => ({ PropertiesPanel: () => null }));
vi.mock('@/views/Thumbnails/LeftSidebar', () => ({ LeftSidebar: () => null }));
vi.mock('@/components/ui/OnlineUsers', () => ({ OnlineUsers: () => null }));
vi.mock('@/components/ui/CollaborationCursors', () => ({ CollaborationCursors: () => null }));

import { ThumbnailEditor } from '@/views/Thumbnails/ThumbnailEditor';
import { useThumbnailStore } from '@/stores/useThumbnailStore';

describe('ThumbnailEditor · hooks keep their order', () => {
  beforeEach(() => {
    query.isLoading = false; query.error = null; query.data = undefined;
    act(() => { useThumbnailStore.getState().setStep('editor'); });
  });

  it('opens the AI step and comes back without the error view', () => {
    render(<ThumbnailEditor projectId={null} />);
    expect(screen.queryByTestId('ai-view')).toBeNull();
    expect(screen.getByTestId('toolbar')).toBeInTheDocument();

    act(() => { useThumbnailStore.getState().setStep('ai'); });
    expect(screen.getByTestId('ai-view')).toBeInTheDocument();

    act(() => { useThumbnailStore.getState().setStep('editor'); });
    expect(screen.queryByTestId('ai-view')).toBeNull();
    expect(screen.getByTestId('toolbar')).toBeInTheDocument();
  });

  it('shows the editor when a project finishes loading', () => {
    query.isLoading = true;
    const view = render(<ThumbnailEditor projectId="project-1" />);
    expect(screen.queryByTestId('toolbar')).toBeNull();

    query.isLoading = false;
    query.data = { id: 'project-1', thumbnailData: null };
    view.rerender(<ThumbnailEditor projectId="project-1" />);
    expect(screen.getByTestId('toolbar')).toBeInTheDocument();
  });

  it('shows the editor after a load error is retried', () => {
    query.error = { message: 'no connection' };
    const view = render(<ThumbnailEditor projectId="project-1" />);
    expect(screen.getByText('no connection')).toBeInTheDocument();

    query.error = null;
    query.data = { id: 'project-1', thumbnailData: null };
    view.rerender(<ThumbnailEditor projectId="project-1" />);
    expect(screen.getByTestId('toolbar')).toBeInTheDocument();
  });
});
