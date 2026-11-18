'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FileUp, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { TikTokCreator } from '@/lib/autopost/social/api';
import type { MobilePost } from '@/lib/autopost/present';
import { isStudioVideo, platformLabel, StudioError, studioRequest, uploadStudioVideo, type StudioChannel, type ComposerStart } from './studio-api';

const copy = {
  ru: {
    title: 'Новый ролик', previewLabel: 'Предпросмотр', shorten: 'Сократите описание для этой площадки.',
    close: 'Закрыть',
    pick: 'Выбрать видео',
    drop: 'Перетащите видео сюда',
    formats: 'MP4, MOV или WebM, до 2 ГБ',
    replace: 'Заменить видео',
    preview: 'Предпросмотр ролика',
    channel: 'Канал',
    name: 'Название',
    description: 'Описание',
    visibility: 'Видимость',
    choose: 'Выбрать',
    public: 'Открытый доступ',
    unlisted: 'По ссылке',
    private: 'Только я',
    audience: 'Ролик предназначен для детей?',
    yes: 'Да',
    no: 'Нет',
    when: 'Время выхода',
    auto: 'Ближайший свободный слот',
    manual: 'Выбрать дату и время',
    day: 'Дата выхода',
    time: 'Время выхода',
    timezone: 'Часовой пояс',
    schedule: 'Запланировать ролик',
    preparing: 'Проверяем видео',
    loadingCreator: 'Получаем настройки TikTok',
    tryAgain: 'Повторить',
    comments: 'Разрешить комментарии',
    duet: 'Разрешить дуэты',
    stitch: 'Разрешить Stitch',
    ownBrand: 'Продвигаю свой бренд',
    paidBrand: 'Рекламирую сторонний бренд',
    maxDuration: 'Максимальная длительность, сек.',
    contentConsent: 'Подтверждаю, что могу опубликовать это видео в выбранном аккаунте.',
    youtubeTerms: 'Условия YouTube',
    instagramConsent: 'Подтверждаю, что этот Reel будет опубликован в открытом доступе.',
    tiktokConsent: 'Подтверждаю публикацию с выбранными настройками и принимаю условия использования музыки TikTok.',
    music: 'Условия использования музыки TikTok',
    invalidFile: 'Выберите видео MP4, MOV или WebM размером до 2 ГБ.',
    invalidTime: 'Выберите время в будущем.',
    tooClose: 'Выберите время не раньше чем через 15 минут.',
    conflict: 'Время занято или недоступно по правилам канала. Выберите другое.',
    reconnection: 'Подключите канал заново и повторите попытку.',
    creatorError: 'Настройки TikTok не загрузились. Проверьте подключение канала.',
    unexpected: 'Не получилось запланировать ролик. Попробуйте снова.',
  },
  en: {
    title: 'New video', previewLabel: 'Preview', shorten: 'Shorten the description for this platform.',
    close: 'Close',
    pick: 'Choose video',
    drop: 'Drop your video here',
    formats: 'MP4, MOV or WebM, up to 2 GB',
    replace: 'Replace video',
    preview: 'Video preview',
    channel: 'Channel',
    name: 'Title',
    description: 'Description',
    visibility: 'Visibility',
    choose: 'Choose',
    public: 'Public',
    unlisted: 'Unlisted',
    private: 'Only me',
    audience: 'Is this video made for kids?',
    yes: 'Yes',
    no: 'No',
    when: 'Publishing time',
    auto: 'Next available slot',
    manual: 'Choose date and time',
    day: 'Publish date',
    time: 'Publish time',
    timezone: 'Time zone',
    schedule: 'Schedule video',
    preparing: 'Checking the video',
    loadingCreator: 'Getting TikTok settings',
    tryAgain: 'Try again',
    comments: 'Allow comments',
    duet: 'Allow Duet',
    stitch: 'Allow Stitch',
    ownBrand: 'Promote my own brand',
    paidBrand: 'Promote another brand',
    maxDuration: 'Maximum duration, seconds',
    contentConsent: 'I confirm I can publish this video to the selected account.',
    youtubeTerms: 'YouTube Terms',
    instagramConsent: 'I confirm this Reel will be published publicly.',
    tiktokConsent: 'I confirm these publishing settings and agree to TikTok Music Usage Confirmation.',
    music: 'TikTok Music Usage Confirmation',
    invalidFile: 'Choose an MP4, MOV or WebM video up to 2 GB.',
    invalidTime: 'Pick a future date and time.',
    tooClose: 'Choose a time at least 15 minutes away.',
    conflict: 'This slot conflicts with the channel schedule. Pick a different time.',
    reconnection: 'Reconnect the channel and try again.',
    creatorError: 'Could not load TikTok settings. Check the channel connection.',
    unexpected: 'Could not schedule the video. Please try again.',
  },
};
const privacyLabels = {
  ru: { SELF_ONLY: 'Только я', PUBLIC_TO_EVERYONE: 'Все', MUTUAL_FOLLOW_FRIENDS: 'Друзья', FOLLOWER_OF_CREATOR: 'Подписчики' },
  en: { SELF_ONLY: 'Only me', PUBLIC_TO_EVERYONE: 'Everyone', MUTUAL_FOLLOW_FRIENDS: 'Friends', FOLLOWER_OF_CREATOR: 'Followers' },
};
const field = 'min-h-11 w-full rounded-lg border border-[#dce3ef] bg-white px-3 text-sm outline-offset-2 focus-visible:outline-2 focus-visible:outline-[#2854ec]';
const button = 'rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2854ec]';
const defaultTik = { allowComments: false, allowDuet: false, allowStitch: false, brandOrganic: false, brandedContent: false };

export function Composer({ lang, channels, initial, onClose, onScheduled }: {
  initial: ComposerStart;
  lang: 'ru' | 'en';
  channels: StudioChannel[];
  onClose: () => void;
  onScheduled: (post: MobilePost) => void;
}) {
  const c = copy[lang];
  const available = channels.filter((channel) => channel.available && channel.connection === 'ok');
  const [channelId, setChannelId] = useState(() => available.find(ch => ch.id === initial.channelId)?.id ?? '');
  const selected = available.find((channel) => channel.id === channelId);
  const [file, setFile] = useState<File | null>(initial.file ?? null);
  const [preview, setPreview] = useState('');
  const [title, setTitle] = useState(() => initial.file?.name.replace(/\.[^.]+$/, '').slice(0, 100) ?? '');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'unlisted' | 'private' | ''>('');
  const [audience, setAudience] = useState('');
  const [manual, setManual] = useState(!!initial.day);
  const [consent, setConsent] = useState(false);
  const [tiktok, setTiktok] = useState(defaultTik);
  const [tikPrivacy, setTikPrivacy] = useState('');
  const [creator, setCreator] = useState<TikTokCreator | null>(null);
  const [creatorFailed, setCreatorFailed] = useState(false);
  const [creatorRetry, setCreatorRetry] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const uploaded = useRef<{ file: File; fileId: string } | null>(null);
  const isTikTok = selected?.platform === 'tiktok';
  const isYouTube = selected?.platform === 'youtube';

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);

  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    setCreator(null);
    setCreatorFailed(false);
    if (!isTikTok) return;
    const controller = new AbortController();
    void studioRequest<{ creator: TikTokCreator }>('?creatorFor=' + encodeURIComponent(channelId), { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setCreator(result.creator); })
      .catch(() => { if (!controller.signal.aborted) setCreatorFailed(true); });
    return () => controller.abort();
  }, [channelId, creatorRetry, isTikTok]);

  function pickFile(candidate: File | undefined) {
    if (!candidate) return;
    if (!isStudioVideo(candidate)) {
      setError(c.invalidFile);
      return;
    }
    setError('');
    setConsent(false);
    setFile(candidate);
    uploaded.current = null;
    if (!title) setTitle(candidate.name.replace(/\.[^.]+$/, '').slice(0, 100));
  }

  function chooseChannel(id: string) {
    setChannelId(id);
    setVisibility('');
    setAudience('');
    setTikPrivacy('');
    setTiktok(defaultTik);
    setConsent(false);
    setCreator(null);
    setCreatorFailed(false);
  }

  const validTikTok = Boolean(creator && tikPrivacy && (!tiktok.brandedContent || tikPrivacy !== 'SELF_ONLY'));
  const descriptionLimit = isYouTube ? 5000 : 2100;
  const canSchedule = Boolean(file && selected && title.trim() && description.length <= descriptionLimit && consent
    && (!isYouTube || (visibility && audience)) && (!isTikTok || validTikTok));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSchedule || !file || !selected || busy) return;
    setError('');
    const values = new FormData(event.currentTarget);
    const at = manual ? new Date(String(values.get('publish-day')) + 'T' + String(values.get('publish-time'))) : null;
    if (at && (!Number.isFinite(at.getTime()) || at.getTime() <= Date.now())) { setError(c.invalidTime); return; }
    if (at && at.getTime() - Date.now() < 15 * 60_000) { setError(c.tooClose); return; }
    setBusy(true);
    setProgress(0);
    try {
      if (uploaded.current?.file !== file) {
        const stored = await uploadStudioVideo(file, setProgress);
        uploaded.current = { file, fileId: stored.fileId };
      }
      setProgress(96);
      const result = await studioRequest<{ post: MobilePost }>('', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileId: uploaded.current.fileId,
          channelId,
          title: title.trim(),
          description: description.trim(),
          publishAt: at ? at.toISOString() : 'auto',
          visibility: isYouTube ? visibility : 'public',
          confirmPublication: true,
          madeForKids: isYouTube ? audience === 'yes' : undefined,
          tikTokOptions: isTikTok ? { ...tiktok, privacyLevel: tikPrivacy, consent: true } : undefined,
        }),
      });
      onScheduled(result.post);
    } catch (failure) {
      const code = failure instanceof StudioError ? failure.code : '';
      if (code === 'file_missing') uploaded.current = null;
      let message = c.unexpected;
      if (code === 'not_video' || code === 'too_large') message = c.invalidFile;
      else if (code === 'channel_lost') message = c.reconnection;
      else if (code === 'too_soon') message = c.tooClose;
      else if (['cap', 'gap', 'paused', 'past', 'horizon'].includes(code)) message = c.conflict;
      else if (lang === 'en' && failure instanceof StudioError) message = failure.message;
      setError(message);
    } finally { setBusy(false); }
  }

  return (
    <dialog ref={dialog} aria-labelledby="studio-compose-title" onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }} className="studio-compose fixed inset-0 m-auto max-h-[94dvh] w-[min(96vw,920px)] max-w-none overflow-auto rounded-2xl border-0 bg-white p-0 text-[#15203a] shadow-xl">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-[#e5eaf4] bg-white px-5 py-4 sm:px-7">
        <h2 id="studio-compose-title" className="text-xl font-semibold tracking-tight">{c.title}</h2>
        <button type="button" aria-label={c.close} disabled={busy} onClick={onClose} className={cn(button, 'p-2 text-slate-700 hover:bg-[#edf2ff] disabled:opacity-50')}><X size={20} aria-hidden /></button>
      </header>
      <form onSubmit={(event) => void submit(event)}>
        <fieldset disabled={busy} className="grid min-w-0 items-start gap-6 px-5 py-5 sm:px-7 md:grid-cols-[minmax(0,1fr)_minmax(240px,.7fr)]">
          <section aria-label={c.preview} className="min-w-0 space-y-3 md:col-start-2 md:row-start-1">
            <label onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (!busy) pickFile(event.dataTransfer.files[0]); }} className="flex min-h-20 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-[#abbcd6] bg-[#f4f7fc] p-4 text-[#214bbb] hover:border-[#2854ec] focus-within:outline-2 focus-within:outline-[#2854ec]">
              <input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm" aria-label={file ? c.replace : c.pick} onChange={(event) => pickFile(event.target.files?.[0])} className="sr-only" />
              <FileUp size={23} aria-hidden className="shrink-0" />
              <span className="min-w-0"><span className="block text-sm font-semibold">{file ? c.replace : c.pick}</span><span className="mt-1 block break-all text-xs text-[#465b79]">{file?.name ?? c.formats}</span></span>
            </label>
            {preview && <figure className="overflow-hidden rounded-xl bg-[#182c49] text-white">
              <figcaption className="flex flex-wrap items-center justify-between gap-1 px-4 py-3 text-xs text-[#d4e0ef]">
                <span>{c.previewLabel}</span>{selected && <strong>{platformLabel[selected.platform]}</strong>}
              </figcaption>
              <video src={preview} controls playsInline preload="metadata" aria-label={c.preview} className="block max-h-52 w-full bg-[#101a2b] md:max-h-72" />
              <div className="space-y-1 px-4 py-3">
                {selected && <p className="break-words text-xs text-[#d4e0ef]">{selected.title}</p>}
                {title.trim() && <p className="break-words text-base font-semibold leading-tight">{title.trim()}</p>}
                {description.trim() && <p className="line-clamp-3 whitespace-pre-wrap break-words text-xs leading-relaxed text-[#d4e0ef]">{description.trim()}</p>}
              </div>
            </figure>}
          </section>
          <div className="space-y-4 md:col-start-1 md:row-start-1">
            <label className="grid gap-1.5 text-sm font-semibold">{c.channel}
              <select value={channelId} onChange={(event) => chooseChannel(event.target.value)} className={field} required>
                <option value="">{c.choose}</option>
                {available.map((channel) => <option key={channel.id} value={channel.id}>{platformLabel[channel.platform]} · {channel.title}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">{c.name}
              <input required maxLength={100} value={title} onChange={(event) => { setTitle(event.target.value); setConsent(false); }} className={field} />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">{c.description}
              <textarea rows={3} aria-describedby="studio-caption-count" maxLength={descriptionLimit} value={description} onChange={(event) => { setDescription(event.target.value); setConsent(false); }} className={cn(field, 'resize-y py-2')} />
              <span id="studio-caption-count" className="flex justify-between gap-2 text-xs font-normal tabular-nums text-slate-600"><span>{description.length > descriptionLimit ? c.shorten : ''}</span>{description.length} / {descriptionLimit}</span>
            </label>
            {isYouTube && <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-semibold">{c.visibility}<select required value={visibility} onChange={(event) => { setVisibility(event.target.value as typeof visibility); setConsent(false); }} className={field}><option value="">{c.choose}</option><option value="private">{c.private}</option><option value="unlisted">{c.unlisted}</option><option value="public">{c.public}</option></select></label>
              <label className="grid gap-1.5 text-sm font-semibold">{c.audience}<select required value={audience} onChange={(event) => { setAudience(event.target.value); setConsent(false); }} className={field}><option value="">{c.choose}</option><option value="no">{c.no}</option><option value="yes">{c.yes}</option></select></label>
            </div>}
            {isTikTok && (creator ? <div className="space-y-3 rounded-xl bg-[#f3f6fb] p-3">
              <p className="text-sm font-semibold">{creator.creator_nickname} · {c.maxDuration} {creator.max_video_post_duration_sec}</p>
              <label className="grid gap-1.5 text-sm font-semibold">{c.visibility}
                <select required value={tikPrivacy} onChange={(event) => { setTikPrivacy(event.target.value); setConsent(false); }} className={field}>
                  <option value="">{c.choose}</option>
                  {creator.privacy_level_options.map((value) => <option key={value} value={value} disabled={value === 'SELF_ONLY' && tiktok.brandedContent}>{privacyLabels[lang][value as keyof typeof privacyLabels.ru] ?? value}</option>)}
                </select>
              </label>
              {([{ key: 'allowComments', label: c.comments, disabled: creator.comment_disabled }, { key: 'allowDuet', label: c.duet, disabled: creator.duet_disabled }, { key: 'allowStitch', label: c.stitch, disabled: creator.stitch_disabled }, { key: 'brandOrganic', label: c.ownBrand, disabled: false }, { key: 'brandedContent', label: c.paidBrand, disabled: tikPrivacy === 'SELF_ONLY' }] as const).map(({ key, label, disabled }) => (
                <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={disabled} checked={tiktok[key]} onChange={(event) => { setTiktok({ ...tiktok, [key]: event.target.checked }); setConsent(false); }} className="accent-[#2854ec]" />{label}</label>
              ))}
            </div> : <p className="text-sm text-slate-700">{creatorFailed ? <>{c.creatorError} <button type="button" className="font-semibold underline" onClick={() => setCreatorRetry((value) => value + 1)}>{c.tryAgain}</button></> : c.loadingCreator}</p>)}
            <label className="grid gap-1.5 text-sm font-semibold">{c.when}<select value={manual ? 'manual' : 'auto'} onChange={(event) => { setManual(event.target.value === 'manual'); setConsent(false); }} className={field}><option value="auto">{c.auto}</option><option value="manual">{c.manual}</option></select></label>
            {manual && <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-semibold">{c.day}
                <input name="publish-day" type="date" defaultValue={initial.day} required onInput={() => setConsent(false)} className={field} />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">{c.time}
                <input name="publish-time" type="time" required onInput={() => setConsent(false)} className={field} />
              </label>
              <p className="text-xs text-slate-600 sm:col-span-2">{c.timezone} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
            </div>}
          </div>
          {selected && <div className="rounded-xl bg-[#f4f6fa] p-3 text-sm md:col-span-2">
            <label className="flex items-start gap-2"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} required className="mt-0.5 accent-[#2854ec]" /><span>{isTikTok ? c.tiktokConsent : isYouTube ? c.contentConsent : c.instagramConsent}</span></label>
            {(isTikTok || isYouTube) && <a className="ml-6 mt-1 inline-block text-[#214bbb] underline underline-offset-2" href={isTikTok ? 'https://www.tiktok.com/legal/page/global/music-usage-confirmation/en' : 'https://www.youtube.com/t/terms'} target="_blank" rel="noreferrer">{isTikTok ? c.music : c.youtubeTerms}</a>}
          </div>}
        </fieldset>
        <footer className="sticky bottom-0 border-t border-[#e5eaf4] bg-white px-5 py-4 sm:px-7">
          {error && <p role="alert" className="mb-3 rounded-lg bg-[#fcebee] p-3 text-sm text-rose-900">{error}</p>}
          {busy && <div role="status" className="mb-3 space-y-1.5 text-sm text-[#214bbb]"><span>{progress > 95 ? c.preparing : progress + '%'}</span><progress value={progress} max={100} className="block h-2 w-full accent-[#2854ec]" /></div>}
          <button type="submit" disabled={!canSchedule || busy} className={cn(button, 'min-h-11 w-full bg-[#2854ec] px-4 font-semibold text-white hover:bg-[#2048cf] disabled:bg-[#d8e1f6] disabled:text-[#475d85] sm:w-auto')}>{c.schedule}</button>
        </footer>
      </form>
    </dialog>
  );
}
