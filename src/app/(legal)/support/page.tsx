import type { Metadata } from 'next';
import { AUTOPOST_SUPPORT_EMAIL } from '../autopost-copy';

export const metadata: Metadata = {
  title: 'Auto Post Scheduler Support',
  description: 'Get help signing in, connecting a YouTube channel or scheduling an upload.',
  alternates: { canonical: '/support', languages: {} },
};

const supportUrl = `mailto:${AUTOPOST_SUPPORT_EMAIL}?subject=${encodeURIComponent('Auto Post Scheduler support')}`;

export default function AutopostSupportPage() {
  return (
    <>
      <h1 className="mb-4 text-3xl font-extrabold tracking-tight sm:text-4xl">Auto Post Scheduler support</h1>
      <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
        Write to TubeForge if you need help signing in, connecting your YouTube channel or scheduling a video.
        Tell us what happened, which screen you were on and what device you use.
        Keep passwords and sign-in codes private.
      </p>
      <p className="mb-8 text-sm">
        <a href={supportUrl} className="text-brand-500 underline">{AUTOPOST_SUPPORT_EMAIL}</a>
      </p>
      <section lang="ru">
        <h2 className="mb-3 text-xl font-bold tracking-tight">Поддержка «Автопостинга видео»</h2>
        <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
          Напишите TubeForge, если не получается войти, подключить канал YouTube или запланировать ролик.
          Опишите, что произошло, на каком экране и на каком устройстве.
          Пароли и коды входа оставьте при себе.
        </p>
        <p className="mb-8 text-sm">
          <a href={supportUrl} className="text-brand-500 underline">{AUTOPOST_SUPPORT_EMAIL}</a>
        </p>
      </section>
      <nav aria-label="Auto Post Scheduler documents" className="flex flex-wrap gap-4 text-sm">
        <a href="/privacy#autopost" className="text-brand-500 underline">Privacy policy</a>
        <a href="/terms#autopost" className="text-brand-500 underline">Terms of use</a>
        <a href="/delete-account" className="text-brand-500 underline">Delete account</a>
      </nav>
    </>
  );
}
