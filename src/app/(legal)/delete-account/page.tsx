import type { Metadata } from 'next';
import Link from 'next/link';
import { AUTOPOST_PRIVACY_EMAIL } from '../autopost-copy';
import { metaDeletionStatus, type MetaDeletionStatus } from '@/lib/autopost/meta-deletion-status';
import { deletionStatusText } from './status-text';

export const metadata: Metadata = {
  title: 'Delete your Auto Post Scheduler account',
  description: 'Request deletion of your Auto Post Scheduler account and data from TubeForge.',
  alternates: { canonical: '/delete-account', languages: {} },
};

const deletionUrl = `mailto:${AUTOPOST_PRIVACY_EMAIL}?subject=${encodeURIComponent('Delete my Auto Post Scheduler account')}`;

type Props = { searchParams: Promise<{ confirmation?: string | string[] }> };

function StatusBlock({ code, status }: { code: string; status: MetaDeletionStatus }) {
  const en = deletionStatusText(status, 'en');
  const ru = deletionStatusText(status, 'ru');
  return (
    <section aria-live="polite" data-deletion-status={status.state} className="mb-8 rounded-lg bg-muted p-4 text-sm leading-relaxed">
      <h2 className="mb-2 text-base font-bold">{en.title}</h2>
      <p className="mb-2">
        {en.body} Confirmation code: <code className="break-all font-mono font-semibold">{code}</code>.
        Quote this code if you contact us at {AUTOPOST_PRIVACY_EMAIL}.
      </p>
      <h2 lang="ru" className="mb-2 text-base font-bold">{ru.title}</h2>
      <p lang="ru">
        {ru.body} Код подтверждения: <code className="break-all font-mono font-semibold">{code}</code>.
        Сообщите его, если напишете нам на {AUTOPOST_PRIVACY_EMAIL}.
      </p>
    </section>
  );
}

export default async function AutopostDeleteAccountPage({ searchParams }: Props) {
  const raw = (await searchParams).confirmation;
  const code = typeof raw === 'string' && raw.length > 0 ? raw.slice(0, 64) : null;
  const status = code === null ? null : await metaDeletionStatus(code);
  return (
    <>
      {code !== null && status && <StatusBlock code={code} status={status} />}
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
        Deletion removes your account, channel connections, saved videos, schedule, settings and publication history from our working database right away.
        Videos already published stay on the platforms where you posted them. We keep a security audit record of the deletion.
      </p>
      <section id="facebook-pages" className="mb-8">
        <h2 className="mb-3 text-xl font-bold tracking-tight">Facebook Pages data</h2>
        <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
          For each connected Facebook Page we keep its ID, name, picture and access tokens. To delete them:
        </p>
        <ul className="mb-4 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>Disconnect the Page in the app or the <Link href="/autopost/studio" className="text-brand-500 underline">web studio</Link>. The Page connection and tokens are deleted from our working database right away.</li>
          <li>Or remove Auto Post Scheduler in Facebook Settings, Apps and websites (on some accounts it is listed under Business integrations). This ends our access at once. The saved Page names and pictures stay with us until you disconnect the Pages or ask us to delete them.</li>
          <li>Or write to <a href={`mailto:${AUTOPOST_PRIVACY_EMAIL}`} className="text-brand-500 underline">{AUTOPOST_PRIVACY_EMAIL}</a> from your account email and we will delete the Page data.</li>
        </ul>
      </section>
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
          Вместе с аккаунтом из рабочей базы данных сразу удаляются подключения каналов, сохранённые ролики, расписание, настройки и история публикаций.
          Уже опубликованные ролики остаются в тех соцсетях, куда вы их отправили. Запись об удалении сохраняется в журнале безопасности.
        </p>
        <h3 className="mb-3 text-lg font-bold tracking-tight">Данные страниц Facebook</h3>
        <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
          Для каждой подключённой страницы Facebook мы храним её идентификатор, название, изображение и токены доступа. Чтобы удалить их:
        </p>
        <ul className="mb-8 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>Отключите страницу в приложении или <Link href="/autopost/studio?lang=ru" className="text-brand-500 underline">веб-студии</Link>. Подключение страницы и токены сразу удаляются из рабочей базы данных.</li>
          <li>Или удалите Auto Post Scheduler в настройках Facebook, раздел «Приложения и сайты» (в некоторых аккаунтах он находится в разделе «Бизнес-интеграции»). Это сразу закрывает нам доступ. Сохранённые названия и изображения страниц остаются у нас, пока вы не отключите страницы или не попросите нас их удалить.</li>
          <li>Или напишите на <a href={`mailto:${AUTOPOST_PRIVACY_EMAIL}`} className="text-brand-500 underline">{AUTOPOST_PRIVACY_EMAIL}</a> с почты аккаунта, и мы удалим данные страниц.</li>
        </ul>
      </section>
      <nav aria-label="Auto Post Scheduler help" className="flex flex-wrap gap-4 text-sm">
        <a href="/privacy#autopost" className="text-brand-500 underline">Privacy policy</a>
        <a href="/support" className="text-brand-500 underline">Contact support</a>
      </nav>
    </>
  );
}
