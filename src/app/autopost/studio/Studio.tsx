'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink, Film, Layers, MessageSquare, Plus, Radio, Search } from 'lucide-react';
import { useLocaleStore } from '@/stores/useLocaleStore';
import { cn } from '@/lib/utils';
import { InstallStudio } from '../InstallStudio';
import { Composer } from './Composer';
import { PostDetails } from './PostDetails';
import { platformLabel, studioRequest, type StudioData } from './studio-api';
import type { MobilePost } from '@/lib/autopost/present';

type Tab = 'schedule' | 'stock' | 'history';
type Language = 'ru' | 'en';
const titles = {
  ru: {
    schedule: 'Расписание',
    stock: 'В запасе',
    history: 'История',
    create: 'Новый ролик',
    language: 'Язык',
    calendar: 'Календарь',
    channels: 'Каналы',
    queue: 'Публикации',
    search: 'Найти ролик',
    allDates: 'Все даты', clear: 'Сбросить фильтры', weekEmpty: 'На выбранные даты публикаций пока нет.', count: 'Публикаций',
    all: 'Все площадки',
    next: 'Следующий выход',
    empty: 'Здесь пока нет роликов',
    retry: 'Обновить',
    loadError: 'Данные не обновились. Проверьте интернет и нажмите «Обновить».',
    connect: 'Подключить YouTube',
    connected: 'Подключён',
    reconnect: 'Требуется подключение',
    limited: 'Доступ ограничен',
    channelEmpty: 'Подключите канал, чтобы планировать публикации.',
    noNext: 'В расписании пока пусто',
    pastWeek: 'Прошлая неделя',
    nextWeek: 'Следующая неделя',
    filterEmpty: 'По этим фильтрам ничего не найдено',
    openPost: 'Открыть публикацию',
    noTitle: 'Без названия',
  },
  en: {
    schedule: 'Schedule',
    stock: 'In stock',
    history: 'History',
    create: 'New video',
    language: 'Language',
    calendar: 'Calendar',
    channels: 'Channels',
    queue: 'Publishing',
    search: 'Find a video',
    allDates: 'All dates', clear: 'Clear filters', weekEmpty: 'No publications scheduled for these dates.', count: 'Publications',
    all: 'All platforms',
    next: 'Next to publish',
    empty: 'No videos here yet',
    retry: 'Refresh',
    loadError: 'Could not refresh the workspace. Check your connection and try again.',
    connect: 'Connect YouTube',
    connected: 'Connected',
    reconnect: 'Reconnect required',
    limited: 'Limited access',
    channelEmpty: 'Connect a channel to schedule videos.',
    noNext: 'Your schedule is empty',
    pastWeek: 'Previous week',
    nextWeek: 'Next week',
    filterEmpty: 'No results for these filters',
    openPost: 'Open publication',
    noTitle: 'Untitled',
  },
};
const statusText: Record<Language, Record<MobilePost['status'], string>> = {
  ru: { ready: 'В запасе', scheduled: 'Запланирован', uploading: 'Загрузка', processing: 'Обработка', published: 'Вышел', failed: 'Ошибка', cancelled: 'Отменён' },
  en: { ready: 'In stock', scheduled: 'Scheduled', uploading: 'Uploading', processing: 'Processing', published: 'Published', failed: 'Needs attention', cancelled: 'Cancelled' },
};
const tone: Record<MobilePost['status'], string> = {
  ready: 'text-slate-600', scheduled: 'text-blue-700', uploading: 'text-blue-700', processing: 'text-blue-700',
  published: 'text-emerald-700', failed: 'text-rose-700', cancelled: 'text-slate-600',
};
const tabStatus: Record<Tab, MobilePost['status'][]> = {
  schedule: ['scheduled', 'uploading', 'processing', 'failed'],
  stock: ['ready'],
  history: ['published', 'cancelled'],
};
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2A5BFF]';

function dayKey(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

function withDayOffset(date: Date, offset: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + offset);
  return result;
}

function safePlatformUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && ['www.youtube.com', 'www.instagram.com', 'www.tiktok.com'].includes(url.hostname)) return url.href;
  } catch { /* The queue can contain historical external links. */ }
  return null;
}

export function Studio() {
  const locale = useLocaleStore((s) => s.locale);
  const t = useLocaleStore((s) => s.t);
  const setLocale = useLocaleStore((s) => s.setLocale);
  const lang = locale === 'ru' ? 'ru' : 'en';
  const c = titles[lang];
  const [data, setData] = useState<StudioData | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('schedule');
  const [surface, setSurface] = useState<'queue' | 'channels'>('queue');
  const [network, setNetwork] = useState('');
  const [query, setQuery] = useState('');
  const [week, setWeek] = useState(() => {
    const date = new Date();
    return withDayOffset(date, -((date.getDay() + 6) % 7));
  });
  const [weekOnly, setWeekOnly] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [compose, setCompose] = useState(false);
  const [selectedPost, setSelectedPost] = useState<MobilePost | null>(null);
  const [notice, setNotice] = useState('');
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const result = await studioRequest<StudioData>('', { signal: controller.signal });
      if (!controller.signal.aborted) { setData(result); setError(''); }
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'unavailable');
    }
  }, []);

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 30_000);
    return () => { window.clearInterval(interval); request.current?.abort(); };
  }, [load]);

  const channels = data?.channels;
  const posts = data?.posts;
  const byChannel = useMemo(() => new Map((channels ?? []).map((channel) => [channel.id, channel])), [channels]);
  const selectedChannel = selectedPost ? byChannel.get(selectedPost.channelId) : undefined;
  const visibleWeek = Array.from({ length: 7 }, (_, index) => withDayOffset(week, index));
  const weekStart = dayKey(week);
  const weekEnd = dayKey(visibleWeek[6]);
  const filtered = (posts ?? []).filter((post) => (
    tabStatus[tab].includes(post.status)
    && (!network || byChannel.get(post.channelId)?.platform === network)
    && (!query || (post.title + ' ' + (byChannel.get(post.channelId)?.title ?? '')).toLowerCase().includes(query.trim().toLowerCase()))
  ));
  const counts = new Map<string, number>();
  const matching = filtered.filter((post) => {
    const date = post.publishAt ? dayKey(new Date(post.publishAt)) : '';
    if (date) counts.set(date, (counts.get(date) ?? 0) + 1);
    return day ? date === day : !weekOnly || (date >= weekStart && date <= weekEnd);
  });
  function resetFilters() {
    setQuery(''); setNetwork(''); setDay(null); setWeekOnly(false);
  }
  const next = posts?.find((post) => post.status === 'scheduled' && post.publishAt);
  const time = (value: string) => new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  const hasChannel = channels?.some((channel) => channel.available && channel.connection === 'ok') ?? false;
  const today = dayKey(new Date());

  return (
    <div className="autopost-studio min-h-dvh bg-[#f2f4f8] text-[#15203a] selection:bg-[#dbe5ff]">
      <div className="mx-auto grid max-w-[1600px] md:grid-cols-[208px_minmax(0,1fr)]">
        <aside className="border-b border-[#dfe5ef] bg-[#f9fafc] px-5 pt-4 md:sticky md:top-0 md:h-dvh md:border-b-0 md:border-r md:px-5 md:pt-7">
          <Link href="/autopost" className={cn('inline-flex items-center gap-3 rounded-lg font-semibold', focus)}>
            <Image src="/autopost/icon.png" width={34} height={34} alt="" className="rounded-lg" />
            Auto Post
          </Link>
          <nav aria-label={lang === 'ru' ? 'Разделы кабинета' : 'Workspace sections'} className="mt-4 flex flex-wrap gap-1 pb-3 md:mt-10 md:flex-col md:flex-nowrap md:gap-2">
            <button type="button" aria-pressed={surface === 'queue'} onClick={() => setSurface('queue')} className={cn('flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-white', surface === 'queue' && 'bg-[#e5ecff] text-[#214bbb]', focus)}><Layers size={17} aria-hidden />{c.queue}</button>
            <button type="button" aria-pressed={surface === 'channels'} onClick={() => setSurface('channels')} className={cn('flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-white', surface === 'channels' && 'bg-[#e5ecff] text-[#214bbb]', focus)}><Radio size={17} aria-hidden />{c.channels}</button>
            <Link href="/publish/calendar" className={cn('flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-white', focus)}><CalendarDays size={17} aria-hidden />{c.calendar}</Link>
            <Link href="/support" className={cn('flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-white', focus)}><MessageSquare size={17} aria-hidden />{t('autopost.support')}</Link>
            <InstallStudio />
          </nav>
        </aside>
        <main className="min-w-0 px-4 pb-12 pt-5 sm:px-8 md:pt-8 xl:px-12">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dbe1eb] pb-5">
            <h1 className="text-3xl font-semibold tracking-tight text-[#15203a] sm:text-4xl">{c[surface]}</h1>
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label={c.language} value={lang} onChange={(event) => setLocale(event.target.value === 'ru' ? 'ru' : 'en')} className={cn('min-h-11 rounded-lg border border-[#dbe2ef] bg-white px-2 text-sm', focus)}>
                <option value="ru">Русский</option>
                <option value="en">English</option>
              </select>
              {data && (hasChannel
                ? <button type="button" onClick={() => setCompose(true)} className={cn('inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#2854ec] px-4 font-semibold text-white hover:bg-[#2048cf]', focus)}><Plus size={18} aria-hidden />{c.create}</button>
                : <Link href="/publish" className={cn('inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#2854ec] px-4 font-semibold text-white hover:bg-[#2048cf]', focus)}><Radio size={17} aria-hidden />{c.connect}</Link>)}
            </div>
          </header>
          {notice && <p role="status" className="mt-4 rounded-xl bg-[#e5f4ed] p-4 text-sm font-semibold text-emerald-900">{notice}</p>}
          {error && <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-white p-4 text-sm text-rose-800">{c.loadError}<button type="button" onClick={() => void load()} className={cn('font-semibold underline', focus)}>{c.retry}</button></div>}
          {!data && !error && <div aria-busy="true" className="mt-6 space-y-3"><div className="h-20 rounded-xl bg-white" /><div className="h-44 rounded-xl bg-white" /></div>}
          {data && surface === 'channels' && <section className="mt-6 divide-y divide-[#e4e9f1] rounded-xl bg-white px-5">
            {data.channels.map((channel) => (
              <div key={channel.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                <div className="min-w-0"><p className="truncate font-semibold">{channel.title}</p><p className="mt-0.5 text-sm text-slate-600">{platformLabel[channel.platform]}</p></div>
                <span className={cn('text-sm font-medium', channel.available && channel.connection === 'ok' ? 'text-emerald-700' : 'text-amber-800')}>{!channel.available ? c.limited : channel.connection === 'ok' ? c.connected : c.reconnect}</span>
              </div>
            ))}
            {!data.channels.length && <p className="py-5 text-sm text-slate-600">{c.channelEmpty}</p>}
          </section>}
          {data && surface === 'queue' && <div className="mt-6 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_260px]">
            <section aria-label={c.queue} className="min-w-0 overflow-hidden rounded-xl bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e7ebf3] px-4 py-3 sm:px-5">
                <div className="flex flex-wrap gap-1" aria-label={c.queue}>
                  {(['schedule', 'stock', 'history'] as const).map((item) => <button key={item} type="button" onClick={() => { setTab(item); setDay(null); setWeekOnly(false); }} aria-pressed={tab === item} className={cn('min-h-9 rounded-lg px-3 text-sm font-semibold hover:bg-[#edf2ff]', tab === item ? 'bg-[#e8eeff] text-[#2048c6]' : 'text-slate-600', focus)}>{c[item]}</button>)}
                </div>
                <select aria-label={c.all} value={network} onChange={(event) => setNetwork(event.target.value)} className={cn('h-9 max-w-full rounded-lg border border-[#dbe2ef] bg-white px-2 text-sm', focus)}>
                  <option value="">{c.all}</option>
                  {Object.entries(platformLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </div>
              {tab === 'schedule' && <div className="border-b border-[#e7ebf3] px-4 py-4 sm:px-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(week)}</p>
                  <div className="flex items-center gap-2">
                    <button type="button" aria-pressed={!weekOnly && !day} onClick={() => { setWeekOnly(false); setDay(null); }} className={cn('min-h-9 rounded-md px-2 text-xs font-semibold', !weekOnly && !day ? 'bg-[#e8eeff] text-[#2048c6]' : 'text-slate-600 hover:bg-[#edf2ff]', focus)}>{c.allDates}</button>
                    <button type="button" onClick={() => { setWeekOnly(true); setWeek(withDayOffset(week, -7)); setDay(null); }} aria-label={c.pastWeek} className={cn('rounded-md p-1.5 text-slate-700 hover:bg-slate-100', focus)}><ChevronLeft size={17} aria-hidden /></button>
                    <button type="button" onClick={() => { setWeekOnly(true); setWeek(withDayOffset(week, 7)); setDay(null); }} aria-label={c.nextWeek} className={cn('rounded-md p-1.5 text-slate-700 hover:bg-slate-100', focus)}><ChevronRight size={17} aria-hidden /></button>
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {visibleWeek.map((date) => {
                    const key = dayKey(date);
                    return <button key={key} type="button" aria-label={new Intl.DateTimeFormat(lang, { dateStyle: 'full' }).format(date) + '. ' + c.count + ': ' + (counts.get(key) ?? 0)} aria-current={key === today ? 'date' : undefined} aria-pressed={day === key} onClick={() => setDay(day === key ? null : key)} className={cn('grid min-h-14 place-content-center rounded-lg text-center transition-colors hover:bg-[#edf2ff]', day === key ? 'bg-[#2854ec] text-white hover:bg-[#2048cf]' : 'text-slate-700', focus)}>
                      <span className="text-xs">{new Intl.DateTimeFormat(lang, { weekday: 'short' }).format(date)}</span>
                      <span className={cn('text-base font-semibold tabular-nums', key === today && day !== key && 'text-[#2048c6]')}>{date.getDate()}</span>
                      <span aria-hidden className={cn('mx-auto mt-1 h-1 w-3 rounded-full', counts.has(key) ? (day === key ? 'bg-white' : 'bg-[#2854ec]') : 'bg-transparent')} />
                    </button>;
                  })}
                </div>
              </div>}
              <div className="px-4 pt-4 sm:px-5">
                <label className="flex items-center gap-2 rounded-lg border border-[#dbe2ef] px-3 text-slate-600 focus-within:border-[#2854ec]">
                  <Search size={17} aria-hidden /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={c.search} placeholder={c.search} className="h-10 min-w-0 flex-1 bg-transparent text-sm text-[#15203a] outline-none placeholder:text-slate-600" />
                </label>
              </div>
              {matching.length ? <ul className="divide-y divide-[#e7ebf3] px-4 pb-2 pt-2 sm:px-5">
                {matching.map((post) => {
                  const channel = byChannel.get(post.channelId);
                  const href = post.status === 'published' ? safePlatformUrl(post.platformUrl) : null;
                  return <li key={post.id} className="flex items-center gap-3 py-3">
                    <span className="flex h-12 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[#ecf0f7] text-slate-500">{post.thumbnailUrl ? <img src={post.thumbnailUrl} alt="" className="size-full object-cover" loading="lazy" /> : <Film size={17} aria-hidden />}</span>
                    <div className="min-w-0 flex-1">
                      <button type="button" aria-haspopup="dialog" onClick={() => setSelectedPost(post)} className={cn('block max-w-full truncate rounded text-left text-sm font-semibold hover:text-[#234bc5] hover:underline sm:text-base', focus)}>
                        {post.title || c.noTitle}
                      </button>
                      <p className="truncate text-xs text-slate-600">{channel ? platformLabel[channel.platform] + ' · ' + channel.title : ''}{post.publishAt ? ' · ' + time(post.publishAt) : ''}</p>
                    </div>
                    <span className={cn('inline-flex max-w-28 shrink-0 items-center gap-1.5 text-right text-xs font-semibold', tone[post.status])}><span aria-hidden className="hidden size-1.5 rounded-full bg-current sm:inline-block" />{statusText[lang][post.status]}</span>
                    {href && <a href={href} target="_blank" rel="noopener noreferrer" aria-label={c.openPost} className={cn('shrink-0 rounded-md p-1.5 text-[#234bc5] hover:bg-[#edf2ff]', focus)}><ExternalLink size={16} aria-hidden /></a>}
                  </li>;
                })}
              </ul> : <div className="px-5 py-8 text-sm text-slate-600"><p>{query || network ? c.filterEmpty : day || weekOnly ? c.weekEmpty : c.empty}</p>
                {(query || network || day || weekOnly) && <button type="button" onClick={resetFilters} className={cn('mt-2 min-h-10 rounded text-sm font-semibold text-[#214bbb] underline underline-offset-4', focus)}>{c.clear}</button>}
              </div>}
            </section>
            <aside className="grid gap-3 rounded-xl bg-[#183354] p-5 text-[#f7faff]">
              <h2 className="text-sm font-semibold text-[#ccdcf4]">{c.next}</h2>
              {next ? <button type="button" aria-haspopup="dialog" onClick={() => setSelectedPost(next)} className="min-h-11 rounded text-left text-xl font-semibold leading-tight break-words underline decoration-[#627f9f] underline-offset-4 hover:decoration-white focus-visible:outline-2 focus-visible:outline-white">{next.title || c.noTitle}</button> : <p className="text-xl font-semibold leading-tight">{c.noNext}</p>}
              {next?.publishAt && <p className="text-sm text-[#ccdcf4]">{time(next.publishAt)}</p>}
            </aside>
          </div>}
        </main>
      </div>
      {selectedPost && <PostDetails key={selectedPost.id} lang={lang} post={selectedPost}
        status={statusText[lang][selectedPost.status]}
        channel={selectedChannel ? platformLabel[selectedChannel.platform] + ' · ' + selectedChannel.title : ''}
        canPublish={Boolean(selectedChannel?.available && selectedChannel.connection === 'ok')}
        onClose={() => setSelectedPost(null)} onRefresh={() => void load()}
        onChanged={(post) => {
          setSelectedPost(null);
          resetFilters();
          setTab(post.status === 'cancelled' ? 'history' : 'schedule');
          setNotice(post.title + ' · ' + statusText[lang][post.status] + (post.publishAt ? ' · ' + time(post.publishAt) : ''));
          void load();
        }}
      />}
      {compose && channels && <Composer lang={lang} channels={channels} onClose={() => setCompose(false)} onScheduled={(post) => {
        setCompose(false);
        setSurface('queue');
        setTab(post.status === 'ready' ? 'stock' : 'schedule');
        resetFilters();
        setNotice(post.title + ' · ' + statusText[lang][post.status] + (post.publishAt ? ' · ' + time(post.publishAt) : ''));
        void load();
      }} />}
    </div>
  );
}
