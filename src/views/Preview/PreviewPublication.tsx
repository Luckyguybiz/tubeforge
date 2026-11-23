'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { editorMediaUrl } from '@/lib/autopost/editor-source-url';
import { studioRequest, StudioError } from '@/app/autopost/studio/studio-api';
import type { MobilePost } from '@/lib/autopost/present';
import { useLocaleStore } from '@/stores/useLocaleStore';

type Scene = { id: string; label: string | null; videoUrl: string | null; status: string };
type Props = {
  projectId: string;
  userId: string;
  scenes: Scene[];
  channels: { id: string; title: string }[];
  ready: boolean;
  onSelectScene?: (id: string) => void;
  onPublished: (post: MobilePost) => void;
};
const field =
  'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground';
const active = (post?: MobilePost | null) =>
  !!post && ['scheduled', 'ready', 'uploading', 'processing'].includes(post.status);

export function PreviewPublication({
  projectId,
  userId,
  scenes,
  channels,
  ready,
  onPublished,
  onSelectScene,
}: Props) {
  const t = useLocaleStore((s) => s.t);
  const cache = useQueryClient();
  const queryKey = ['editor-publication', userId, projectId] as const;
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      studioRequest<{ post: MobilePost | null }>(
        '/editor?projectId=' + encodeURIComponent(projectId),
        { signal },
      ),
    retry: false,
    refetchInterval: (q) => (active(q.state.data?.post) ? 5000 : false),
  });
  const clips = scenes.filter((s) => s.status === 'READY' && s.videoUrl);
  const [clip, setClip] = useState('');
  const [channel, setChannel] = useState('');
  const [privacy, setPrivacy] = useState('private');
  const [audience, setAudience] = useState('');
  const [later, setLater] = useState(false);
  const [at, setAt] = useState('');
  const [consent, setConsent] = useState(false);
  const [newIntent, setNewIntent] = useState(false);
  const [repeatAfter, setRepeatAfter] = useState<string>();
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const delivered = useRef<string | null>(null);
  const sceneId = scenes.length === 1 && clips.length === 1 ? clips[0].id : clip;
  const sceneSource = clips.find((scene) => scene.id === sceneId)?.videoUrl ?? null;
  const supported = !!editorMediaUrl(sceneSource);
  const channelId = channel || (channels.length === 1 ? channels[0].id : '');
  const post = query.data?.post;
  const queueHref = '/autopost/studio';
  useEffect(() => {
    if (post?.status === 'published' && post.youtubeUrl && delivered.current !== post.id) {
      delivered.current = post.id;
      onPublished(post);
    }
  }, [post, onPublished]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (inFlight.current || !ready || !supported || !sceneId || !channelId || !consent || !audience)
      return;
    const date = later ? new Date(at) : null;
    if (date && (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now())) {
      setError(t('preview.send.invalidTime'));
      return;
    }
    inFlight.current = true;
    setPosting(true);
    setError('');
    try {
      await cache.cancelQueries({ queryKey });
      const result = await studioRequest<{ post: MobilePost }>('/editor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          sceneId,
          repeatAfter,
          expectedVideoUrl: sceneSource,
          channelId,
          visibility: privacy,
          madeForKids: audience === 'yes',
          confirmed: true,
          publishAt: date ? date.toISOString() : 'now',
        }),
      });
      cache.setQueryData(queryKey, result);
      setNewIntent(false);
      setConsent(false);
    } catch (cause) {
      const code = cause instanceof StudioError ? cause.code : '';
      const message: Record<string, string> = {
        use_file: 'useFile',
        clip_changed: 'changed',
        intent_changed: 'openStudio',
        clip_missing: 'useFile',
        age_confirmation_required: 'openStudio',
        invalid_origin: 'openStudio',
        channel_lost: 'openStudio',
        past: 'invalidTime',
        too_close: 'invalidTime',
      };
      setError(
        message[code]
          ? t('preview.send.' + message[code])
          : cause instanceof Error
            ? cause.message
            : t('preview.publishError'),
      );
    } finally {
      inFlight.current = false;
      setPosting(false);
    }
  }
  const showForm = !query.isLoading && !query.isError && (!post || newIntent);
  return (
    <section
      aria-label={t('preview.publishToYoutube')}
      className="space-y-4 rounded-2xl border border-border bg-card p-5"
    >
      <h2 className="text-lg font-semibold">{t('preview.publishToYoutube')}</h2>
      {query.isLoading && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('common.loading')}
        </p>
      )}
      {query.isError && (
        <p role="status" className="text-sm">
          {t('preview.send.openStudio')}
        </p>
      )}
      {post && !newIntent && (
        <div className="space-y-2" aria-live="polite">
          <p className="font-semibold">{post.title}</p>
          <p className="text-sm">
            {t('preview.send.' + post.status)}
            {post.status === 'uploading' && post.uploadProgress != null
              ? ' · ' + post.uploadProgress + '%'
              : ''}
          </p>
          {post.status === 'published' && post.youtubeUrl && (
            <a
              className="text-sm font-semibold underline"
              href={post.youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('preview.send.watch')}
            </a>
          )}
          <button
            type="button"
            onClick={() => {
              setRepeatAfter(
                post.status === 'published' || post.status === 'cancelled' ? post.id : undefined,
              );
              setNewIntent(true);
              setConsent(false);
              setError('');
            }}
            className="block text-sm underline"
          >
            {t('preview.send.another')}
          </button>
        </div>
      )}
      {showForm && (
        <form onSubmit={submit} className="grid gap-3" onChange={() => setConsent(false)}>
          {scenes.length > 1 && (
            <label className="grid gap-1 text-sm">
              {t('preview.send.scene')}
              <select
                required
                className={field}
                value={clip}
                onChange={(e) => {
                  setClip(e.target.value);
                  onSelectScene?.(e.target.value);
                }}
              >
                <option value="">{t('preview.send.choose')}</option>
                {clips.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label || t('preview.send.scene') + ' ' + (scenes.indexOf(s) + 1)}
                  </option>
                ))}
              </select>
              <span className="text-xs text-muted-foreground">{t('preview.send.whole')}</span>
            </label>
          )}
          <label className="grid gap-1 text-sm">
            {t('preview.send.channel')}
            <select
              required
              className={field}
              value={channelId}
              onChange={(e) => setChannel(e.target.value)}
            >
              <option value="">{t('preview.send.choose')}</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {t('preview.access')}
            <select className={field} value={privacy} onChange={(e) => setPrivacy(e.target.value)}>
              {['private', 'unlisted', 'public'].map((v) => (
                <option key={v} value={v}>
                  {t('preview.privacy.' + v)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {t('preview.send.audience')}
            <select
              required
              className={field}
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
            >
              <option value="">{t('preview.send.choose')}</option>
              <option value="yes">{t('preview.send.children')}</option>
              <option value="no">{t('preview.send.general')}</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={later} onChange={(e) => setLater(e.target.checked)} />
            {t('preview.send.later')}
          </label>
          {later && (
            <label className="grid gap-1 text-sm">
              {t('preview.send.localTime')}
              <input
                type="datetime-local"
                required
                className={field}
                value={at}
                onChange={(e) => setAt(e.target.value)}
              />
            </label>
          )}
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              required
              checked={consent}
              onChange={(e) => {
                e.stopPropagation();
                setConsent(e.target.checked);
              }}
            />
            {t('preview.send.confirm')}
          </label>
          {sceneId && !supported && (
            <p className="text-sm text-muted-foreground">{t('preview.send.useFile')}</p>
          )}
          {!ready && (
            <p className="text-sm text-muted-foreground">{t('preview.completeChecklistHint')}</p>
          )}
          {error && (
            <p role="alert" className="text-sm text-rose-700">
              {error}
            </p>
          )}
          <button
            disabled={
              posting ||
              !ready ||
              !supported ||
              !sceneId ||
              !channelId ||
              !consent ||
              !audience ||
              (later && !at)
            }
            className="min-h-11 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            {posting
              ? t('common.loading')
              : t(later ? 'preview.scheduleBtn' : 'preview.publishBtn')}
          </button>
        </form>
      )}
      <Link className="inline-block text-sm font-semibold underline" href={queueHref}>
        {t('preview.send.studio')}
      </Link>
    </section>
  );
}
