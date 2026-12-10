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
  const instagram = status.network === 'instagram';
  const access = ru
    ? (instagram ? 'сохранённый доступ к этому аккаунту Instagram' : 'сохранённый доступ к этому профилю Threads')
    : (instagram ? 'the Instagram access we stored for this account' : 'the Threads access we stored for this profile');
  const none = ru
    ? (instagram ? 'Доступа к этому аккаунту Instagram у нас не было' : 'Доступа к этому профилю Threads у нас не было')
    : (instagram ? 'We had no access stored for this Instagram account' : 'We had no access stored for this Threads profile');
  const profile = instagram ? 'the account name and picture' : 'the profile name and picture';
  // A cleaned channel lost what Meta told us about the account; the channel itself and the person's schedule stay.
  const cleaned = status.channels > 0;
  const result = ru
    ? (status.removed > 0 ? `Мы удалили ${access}${cleaned ? ' вместе с его названием и изображением' : ''}.`
      : cleaned ? `${none}, а его название и изображение мы удалили.` : `${none}, удалять было нечего.`)
    : (status.removed > 0 ? `We deleted ${access}${cleaned ? ', along with ' + profile : ''}.`
      : cleaned ? `${none}, and we deleted ${profile}.` : `${none}, so there was nothing to delete.`);
  const stays = !cleaned ? ''
    : ru ? ' Канал остаётся в списке как отключённый, с вашим расписанием, пока вы его не удалите.'
      : ' The channel stays in your list as disconnected, with your own schedule, until you remove it.';
  return {
    title: instagram
      ? (ru ? 'Удаление данных Instagram выполнено' : 'Instagram data deletion completed')
      : (ru ? 'Удаление данных Threads выполнено' : 'Threads data deletion completed'),
    body: (ru ? `Запрос от Meta получен ${date}. ` : `We received this request from Meta on ${date}. `) + result + stays,
  };
}
