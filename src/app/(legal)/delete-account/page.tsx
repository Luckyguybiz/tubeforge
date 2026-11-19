import type { Metadata } from 'next';
import { AUTOPOST_PRIVACY_EMAIL } from '../autopost-copy';

export const metadata: Metadata = {
  title: 'Delete your Auto Post Scheduler account',
  description: 'Request deletion of your Auto Post Scheduler account and data from TubeForge.',
  alternates: { canonical: '/delete-account', languages: {} },
};

const deletionUrl = `mailto:${AUTOPOST_PRIVACY_EMAIL}?subject=${encodeURIComponent('Delete my Auto Post Scheduler account')}`;

export default function AutopostDeleteAccountPage() {
  return (
    <>
      <h1 className="mb-4 text-3xl font-extrabold tracking-tight sm:text-4xl">Delete your Auto Post Scheduler account</h1>
      <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
        Enter your account email in the request form. We will verify that you own the account before deleting it.
        You can also email us from the address you use to sign in.
      </p>
      <p className="mb-4 text-sm">
        <a href="/support?lang=en&topic=delete-account" className="font-semibold text-brand-500 underline">Request account deletion</a>
        {' · '}<a href={deletionUrl} className="text-brand-500 underline">{AUTOPOST_PRIVACY_EMAIL}</a>
      </p>
      <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
        If you still have the app, open Profile and choose Delete account.
        If the app asks you to resolve a TubeForge account restriction first, contact us by email for help with the request.
      </p>
      <p className="mb-8 text-sm leading-relaxed text-muted-foreground">
        Deletion removes your account, channel connections, saved videos, schedule, settings and publication history.
        Videos already published stay on the platforms where you posted them. We keep a security audit record of the deletion.
      </p>
      <section lang="ru">
        <h2 className="mb-3 text-xl font-bold tracking-tight">Удалить аккаунт «Автопостинга видео»</h2>
        <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
          Укажите в форме почту, с которой входите в приложение. Перед удалением мы проверим, что аккаунт принадлежит вам.
          Также можно написать нам напрямую с этой почты.
        </p>
        <p className="mb-4 text-sm">
          <a href="/support?lang=ru&topic=delete-account" className="font-semibold text-brand-500 underline">Запросить удаление аккаунта</a>
          {' · '}<a href={deletionUrl} className="text-brand-500 underline">{AUTOPOST_PRIVACY_EMAIL}</a>
        </p>
        <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
          Если приложение у вас есть, откройте «Профиль» и выберите «Удалить аккаунт».
          Если приложение сообщает об ограничении аккаунта TubeForge, напишите нам, чтобы мы помогли с запросом.
        </p>
        <p className="mb-8 text-sm leading-relaxed text-muted-foreground">
          Вместе с аккаунтом удаляются подключения каналов, сохранённые ролики, расписание, настройки и история публикаций.
          Уже опубликованные ролики остаются в тех соцсетях, куда вы их отправили. Запись об удалении сохраняется в журнале безопасности.
        </p>
      </section>
      <nav aria-label="Auto Post Scheduler help" className="flex flex-wrap gap-4 text-sm">
        <a href="/privacy#autopost" className="text-brand-500 underline">Privacy policy</a>
        <a href="/support" className="text-brand-500 underline">Contact support</a>
      </nav>
    </>
  );
}
