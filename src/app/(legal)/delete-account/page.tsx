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
        To request deletion, email TubeForge from the address you use to sign in.
        We use the account email to verify your request. Keep passwords and sign-in codes private.
      </p>
      <p className="mb-4 text-sm">
        <a href={deletionUrl} className="font-semibold text-brand-500 underline">Request deletion</a>
        {' · '}{AUTOPOST_PRIVACY_EMAIL}
      </p>
      <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
        If you still have the app, open Profile and choose Delete account.
        If the app asks you to resolve a TubeForge account restriction first, contact us by email for help with the request.
      </p>
      <p className="mb-8 text-sm leading-relaxed text-muted-foreground">
        Deletion removes your account, channel connections, saved videos, schedule, settings and publication history.
        Videos already uploaded stay on YouTube. We keep a security audit record of the deletion.
      </p>
      <section lang="ru">
        <h2 className="mb-3 text-xl font-bold tracking-tight">Удалить аккаунт «Автопостинга видео»</h2>
        <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
          Напишите TubeForge с адреса, который вы используете для входа. По нему мы проверим запрос.
          Пароли и коды входа оставьте при себе.
        </p>
        <p className="mb-4 text-sm">
          <a href={deletionUrl} className="font-semibold text-brand-500 underline">Запросить удаление</a>
          {' · '}{AUTOPOST_PRIVACY_EMAIL}
        </p>
        <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
          Если приложение у вас есть, откройте «Профиль» и выберите «Удалить аккаунт».
          Если приложение сообщает об ограничении аккаунта TubeForge, напишите нам, чтобы мы помогли с запросом.
        </p>
        <p className="mb-8 text-sm leading-relaxed text-muted-foreground">
          Вместе с аккаунтом удаляются подключения каналов, сохранённые ролики, расписание, настройки и история публикаций.
          Уже загруженные ролики остаются на YouTube. Запись об удалении сохраняется в журнале безопасности.
        </p>
      </section>
      <nav aria-label="Auto Post Scheduler help" className="flex flex-wrap gap-4 text-sm">
        <a href="/privacy#autopost" className="text-brand-500 underline">Privacy policy</a>
        <a href="/support" className="text-brand-500 underline">Contact support</a>
      </nav>
    </>
  );
}
