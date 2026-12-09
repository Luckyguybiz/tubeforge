import { PLAN_LIMITS, PLAN_PRICES, TRIAL_DAYS, type AutopostPlan, type BillingInterval, type PaidPlan } from '@/lib/autopost/billing/plans';
import { landingCopy, type Plural } from './landing-copy';
import { landingNetworks, type LandingNetwork, type NetworkItem, type NetworkState } from './landing-networks';
import { isStudioLanguage, marketDemoPath, marketLang, productName, type MarketLocale } from './market-locales';

export const appStoreUrl = 'https://apps.apple.com/app/apple-store/id6835879670?pt=127948612&ct=autopost_launch_website&mt=8';

/** Fills {name} placeholders; an unknown name stays visible so a broken line is easy to spot. */
export function fill(text: string, values: Record<string, string | number>) {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => key in values ? String(values[key]) : match);
}

export function countText(locale: MarketLocale, value: number) {
  return new Intl.NumberFormat(marketLang(locale)).format(value);
}

/** Picks the plural form with Intl.PluralRules and puts the formatted number into {count}. */
export function plural(locale: MarketLocale, forms: Plural, count: number, values: Record<string, string | number> = {}) {
  const category = new Intl.PluralRules(marketLang(locale)).select(count);
  return fill(forms[category] ?? forms.other, { count: countText(locale, count), ...values });
}

/** "YouTube, Telegram and X" in the grammar of the language. */
export function listText(locale: MarketLocale, names: string[]) {
  return new Intl.ListFormat(marketLang(locale), { style: 'long', type: 'conjunction' }).format(names);
}

/** Money in US dollars, without cents when the amount is whole: 12,99 $ and 20 $ in Russian, $12.99 and $20 in English. */
export function priceText(locale: MarketLocale, cents: number) {
  const whole = cents % 100 === 0;
  return new Intl.NumberFormat(marketLang(locale), { style: 'currency', currency: 'USD', minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 }).format(cents / 100);
}

function unitText(locale: MarketLocale, value: number, unit: 'day' | 'year') {
  return new Intl.NumberFormat(marketLang(locale), { style: 'unit', unit, unitDisplay: 'long' }).format(value);
}

/** Share saved by paying for a year instead of twelve months. */
export function yearlySaving(plan: PaidPlan) {
  const { month, year } = PLAN_PRICES[plan];
  return 1 - year / (month * 12);
}

export function studioHref(locale: MarketLocale, view?: 'plans') {
  const query = new URLSearchParams();
  if (view) query.set('view', view);
  // The studio has no Kazakh interface: it opens in the language the person used there before.
  if (locale !== 'en' && isStudioLanguage(locale)) query.set('lang', locale);
  return '/autopost/studio' + (query.size ? '?' + query.toString() : '');
}

const names = (items: NetworkItem[]) => items.map(item => item.name);

export function landingMeta(locale: MarketLocale, networks: NetworkState = landingNetworks()) {
  const { meta } = landingCopy[locale];
  const live = names(networks.live);
  const heading = live.length > 3 ? fill(meta.titleMore, { networks: live.slice(0, 3).join(', ') }) : fill(meta.titleAll, { networks: listText(locale, live) });
  const description = live.length > 5
    ? fill(meta.descriptionMore, { networks: live.slice(0, 5).join(', ') })
    : fill(meta.descriptionAll, { networks: listText(locale, live) });
  return { title: heading + ' | ' + productName(locale), description };
}

export type PlanPrice = { amount: string; period: string; note?: string };
export interface PlanCardModel {
  id: AutopostPlan;
  name: string;
  tagline: string;
  recommended: boolean;
  price: Record<BillingInterval, PlanPrice>;
  items: string[];
  cta: { label: string; href: string };
}
export interface PricingModel {
  title: string;
  period: string;
  monthly: string;
  yearly: string;
  save: string;
  recommended: string;
  plans: PlanCardModel[];
  note: string;
}

const planNames: Record<AutopostPlan, string> = { FREE: 'Free', SOLO: 'Solo', STUDIO: 'Studio' };

function pricingModel(locale: MarketLocale, networks: NetworkState): PricingModel {
  const c = landingCopy[locale].pricing;
  const xLive = networks.live.some(item => item.id === 'x');
  const features = networks.appUpdateLive;
  const items = (plan: AutopostPlan) => {
    const limits = PLAN_LIMITS[plan];
    const statsPeriod = limits.statsDays >= 365 && limits.statsDays % 365 === 0
      ? unitText(locale, limits.statsDays / 365, 'year')
      : unitText(locale, limits.statsDays, 'day');
    return [
      plural(locale, c.channels, limits.channels),
      limits.queue === null ? c.queueUnlimited : plural(locale, c.queue, limits.queue),
      // Batch upload and statistics arrive with iPhone 1.2.6: the web studio and the live app have neither yet.
      ...features ? [plural(locale, c.batch, limits.batch), fill(c.stats, { period: statsPeriod })] : [],
      ...xLive ? [limits.xUnitsPerMonth > 0 ? plural(locale, c.xPosts, limits.xUnitsPerMonth) : c.xPaid] : [],
      // No line for people in the workspace: the product has no shared workspace yet (PlanLimits.members is not used).
    ];
  };
  const paid = (plan: PaidPlan): Record<BillingInterval, PlanPrice> => ({
    month: { amount: priceText(locale, PLAN_PRICES[plan].month), period: c.perMonth },
    year: {
      amount: priceText(locale, PLAN_PRICES[plan].year), period: c.perYear,
      note: fill(c.yearlyMonthly, { price: priceText(locale, Math.round(PLAN_PRICES[plan].year / 12)) }),
    },
  });
  const free = { amount: priceText(locale, 0), period: '' };
  const percent = new Intl.NumberFormat(marketLang(locale), { style: 'percent', maximumFractionDigits: 0 })
    .format(Math.max(yearlySaving('SOLO'), yearlySaving('STUDIO')));
  const trial = unitText(locale, TRIAL_DAYS, 'day');
  return {
    title: c.title, period: c.period, monthly: c.monthly, yearly: c.yearly, recommended: c.recommended,
    save: fill(c.save, { percent }),
    plans: [
      { id: 'FREE', name: planNames.FREE, tagline: c.freeTagline, recommended: false, price: { month: free, year: free }, items: items('FREE'),
        cta: { label: c.startFree, href: studioHref(locale) } },
      { id: 'SOLO', name: planNames.SOLO, tagline: c.soloTagline, recommended: true, price: paid('SOLO'), items: items('SOLO'),
        cta: { label: fill(c.choose, { plan: planNames.SOLO }), href: studioHref(locale, 'plans') } },
      { id: 'STUDIO', name: planNames.STUDIO, tagline: c.studioTagline, recommended: false, price: paid('STUDIO'), items: items('STUDIO'),
        cta: { label: fill(c.choose, { plan: planNames.STUDIO }), href: studioHref(locale, 'plans') } },
    ],
    note: [fill(c.note, { trial }), xLive ? c.xLink : ''].filter(Boolean).join(' '),
  };
}

export type MockRow = { network: LandingNetwork; name: string; status: 'published' | 'queued'; text: string };

/** Everything the landing shows that depends on flags, plans or language, computed once per render. */
export function landingModel(locale: MarketLocale, networks: NetworkState = landingNetworks()) {
  const copy = landingCopy[locale];
  const live = names(networks.live);
  const liveIds = new Set(networks.live.map(item => item.id));

  const preferred: LandingNetwork[] = ['youtube', 'telegram', 'x', 'linkedin', 'bluesky'];
  const mockNetworks = [
    ...preferred.flatMap(id => networks.live.filter(item => item.id === id)),
    ...networks.live.filter(item => !preferred.includes(item.id)),
  ].slice(0, 5);
  const mockTimes = [
    { status: 'published' as const, time: '10:00' }, { status: 'published' as const, time: '10:00' }, { status: 'queued' as const, time: '18:00' },
    { status: 'queued' as const, time: fill(copy.mock.tomorrow, { time: '09:00' }) }, { status: 'queued' as const, time: fill(copy.mock.tomorrow, { time: '09:00' }) },
  ];
  const mock: MockRow[] = mockNetworks.map((item, index) => ({
    network: item.id, name: item.name, status: mockTimes[index].status,
    text: (mockTimes[index].status === 'published' ? copy.mock.published : copy.mock.queued) + ' · ' + mockTimes[index].time,
  }));

  const surfaces = networks.phone.length === networks.live.length && networks.web.length === networks.live.length
    ? copy.networks.surfacesEverywhere
    : networks.phone.length === networks.live.length
      ? fill(copy.networks.surfacesPhoneAll, { web: listText(locale, names(networks.web)) })
      : fill(copy.networks.surfaces, { web: listText(locale, names(networks.web)), phone: listText(locale, names(networks.phone)) });

  // A limit is named only for a network a visitor can use today. Mastodon's note is about the web studio alone.
  const limitTexts: Partial<Record<LandingNetwork, string>> = copy.networks.limits.items;
  const limits = networks.live.flatMap(item => {
    const text = limitTexts[item.id];
    return text && !(item.id === 'mastodon' && item.app) ? [{ id: item.id, name: item.name, text }] : [];
  });

  const review = networks.soon.filter(item => item.review);
  const rest = networks.soon.filter(item => !item.review);
  const soonText = networks.soon.length ? [
    review.length ? plural(locale, copy.networks.soonReview, review.length, { networks: listText(locale, names(review)) }) : '',
    rest.length ? (review.length ? copy.networks.soonRest : plural(locale, copy.networks.soonRestOnly, rest.length)) : '',
    copy.networks.soonFooter,
  ].filter(Boolean).join(' ') : '';

  const rare = (['telegram', 'viber', 'line', 'discord', 'ghost', 'mastodon'] as const).filter(id => liveIds.has(id))
    .map(id => networks.live.find(item => item.id === id)!.name);
  const trial = unitText(locale, TRIAL_DAYS, 'day');
  const faq = [
    ...!liveIds.has('tiktok') && !liveIds.has('instagram')
      ? [{ id: 'tiktok', question: copy.faq.tiktokQuestion, answer: fill(copy.faq.tiktokAnswer, { networks: listText(locale, live) }) }] : [],
    { id: 'buffer', question: copy.faq.bufferQuestion, answer: [
      networks.appUpdateLive ? copy.faq.bufferAnswer : copy.faq.bufferAnswerSingle,
      rare.length > 1 ? fill(copy.faq.bufferRare, { networks: rare.join(', ') }) : '',
    ].filter(Boolean).join(' ') },
    { id: 'free', question: copy.faq.freeQuestion, answer: copy.faq.freeAnswer },
    { id: 'trial', question: copy.faq.trialQuestion, answer: fill(copy.faq.trialAnswer, { trial }) },
    { id: 'background', question: copy.faq.backgroundQuestion, answer: copy.faq.backgroundAnswer },
    { id: 'where', question: copy.faq.whereQuestion, answer: copy.faq.whereAnswer },
    { id: 'access', question: copy.faq.accessQuestion, answer: copy.faq.accessAnswer },
  ];

  const features = [
    { id: 'slots' as const, title: copy.features.slotsTitle, body: copy.features.slotsBody },
    ...networks.appUpdateLive ? [{ id: 'batch' as const, title: copy.features.batchTitle,
      body: fill(copy.features.batchBody, { count: countText(locale, PLAN_LIMITS.SOLO.batch) }) }] : [],
    { id: 'status' as const, title: copy.features.statusTitle, body: copy.features.statusBody },
    ...networks.appUpdateLive ? [{ id: 'caption' as const, title: copy.features.captionTitle, body: copy.features.captionBody }] : [],
    { id: 'devices' as const, title: copy.features.devicesTitle, body: copy.features.devicesBody },
  ];

  return {
    copy,
    networks,
    studio: studioHref(locale),
    demo: marketDemoPath(locale),
    rowLimit: 8,
    mock,
    networksHeading: plural(locale, copy.networks.heading, networks.live.length),
    surfaces,
    limits,
    soonText,
    connectBody: fill(copy.how.connectBody, { networks: live.slice(0, 3).join(', ') }),
    addBody: networks.appUpdateLive ? copy.how.addBody : copy.how.addBodySingle,
    features,
    batchLimit: countText(locale, PLAN_LIMITS.SOLO.batch),
    pricing: pricingModel(locale, networks),
    faq,
  };
}

export type LandingModel = ReturnType<typeof landingModel>;
