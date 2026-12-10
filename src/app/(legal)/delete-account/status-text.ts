import type { MetaDeletionStatus } from '@/lib/autopost/meta-deletion-status';

export type Language = 'en' | 'ru';

const day = (date: Date, language: Language) =>
  new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : 'en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(date);

/** What the status block says, in English and Russian, for a confirmation code from Meta. */
export function deletionStatusText(status: MetaDeletionStatus, language: Language) {
  const ru = language === 'ru';
  if (status.state === 'not_found') return {
    title: ru ? 'Запрос не найден' : 'Request not found',
    body: ru
      ? 'Мы не нашли запрос на удаление с этим кодом. Проверьте ссылку от Meta или напишите нам.'
      : 'We could not find a deletion request with this code. Check the link from Meta or write to us.',
  };
  if (status.state === 'unavailable') return {
    title: ru ? 'Не удалось проверить запрос' : 'Could not check the request',
    body: ru ? 'Сейчас не получается проверить код. Попробуйте позже или напишите нам.' : 'We cannot check this code right now. Try again later or write to us.',
  };
  const date = day(status.receivedAt, language);
  if (status.network === 'instagram') return {
    title: ru ? 'Удаление данных Instagram выполнено' : 'Instagram data deletion completed',
    body: status.removed === 0
      ? (ru ? `Запрос от Meta получен ${date}. Доступа к этому аккаунту Instagram у нас не было, удалять было нечего.`
        : `We received this request from Meta on ${date}. We had no access stored for this Instagram account, so there was nothing to delete.`)
      : (ru ? `Запрос от Meta получен ${date}. Мы удалили сохранённый токен доступа этого аккаунта Instagram, и канал теперь требует нового входа. Название, изображение и расписание канала остаются в вашем аккаунте, пока вы не отключите канал или не удалите аккаунт.`
        : `We received this request from Meta on ${date}. We deleted the Instagram access token we stored for this account, and the channel now needs a new sign-in. The channel name, picture and schedule stay in your account until you disconnect the channel or delete the account.`),
  };
  return {
    title: ru ? 'Удаление данных Threads выполнено' : 'Threads data deletion completed',
    body: status.removed === 0
      ? (ru ? `Запрос от Meta получен ${date}. Доступа к этому профилю Threads у нас не было, удалять было нечего.`
        : `We received this request from Meta on ${date}. We had no access stored for this Threads profile, so there was nothing to delete.`)
      : (ru ? `Запрос от Meta получен ${date}. Мы удалили сохранённый доступ к этому профилю Threads.`
        : `We received this request from Meta on ${date}. We deleted the Threads access we stored for this profile.`),
  };
}
