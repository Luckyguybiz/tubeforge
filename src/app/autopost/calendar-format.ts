import type { MarketLocale } from './market-locales';

const dateStyles = {
  weekday: { weekday: 'short' },
  dayName: { weekday: 'long' },
  fullDate: { weekday: 'long', month: 'long', day: 'numeric' },
  shortDate: { month: 'short', day: 'numeric' },
} as const;

// CLDR Gregorian calendar names. Some Chromium builds accept kk but use root
// placeholders for its months and English names for its weekdays.
const kkDays = ['жексенбі', 'дүйсенбі', 'сейсенбі', 'сәрсенбі', 'бейсенбі', 'жұма', 'сенбі'];
const kkShortDays = ['жс', 'дс', 'сс', 'ср', 'бс', 'жм', 'сб'];
const kkMonths = ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'];

export function calendarFormatter(locale: MarketLocale, style: keyof typeof dateStyles, timeZone?: 'UTC'): (date: Date) => string {
  if (locale !== 'kk') return new Intl.DateTimeFormat(locale, { ...dateStyles[style], timeZone }).format;
  return date => {
    const weekday = timeZone === 'UTC' ? date.getUTCDay() : date.getDay();
    if (style === 'weekday') return kkShortDays[weekday];
    if (style === 'dayName') return kkDays[weekday];
    const month = kkMonths[timeZone === 'UTC' ? date.getUTCMonth() : date.getMonth()];
    const day = timeZone === 'UTC' ? date.getUTCDate() : date.getDate();
    return style === 'shortDate' ? day + ' ' + month.slice(0, 3) + '.' : day + ' ' + month + ', ' + kkDays[weekday];
  };
}
