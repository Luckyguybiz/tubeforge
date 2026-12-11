/**
 * Copy of the Auto Post Scheduler landing page. Every language implements the whole interface, so a missing line fails
 * the type check. Placeholders in braces are filled on the server: {networks} is a list of network names, {count} a
 * number formatted for the language, {price}, {percent}, {trial}, {period} and {plan} are formatted the same way.
 * Plural lines carry every category Intl.PluralRules has for the language (checked by a test).
 */
export type Plural = { other: string; zero?: string; one?: string; two?: string; few?: string; many?: string };

/** Networks with a limit or a condition worth naming before a person connects them. */
export type LimitedNetwork =
  | 'telegram' | 'x' | 'linkedin' | 'bluesky' | 'mastodon' | 'tumblr' | 'discord' | 'wordpress' | 'blogger' | 'ghost'
  | 'misskey' | 'pixelfed' | 'viber' | 'line';

export interface LandingCopy {
  meta: {
    /** Title when more networks work than the {networks} named in it. */
    titleMore: string;
    /** Title when {networks} is the whole list. */
    titleAll: string;
    descriptionMore: string;
    descriptionAll: string;
    ogLocale: string;
  };
  nav: { label: string; networks: string; pricing: string; faq: string; login: string; language: string; home: string; download: string };
  hero: {
    title: string;
    subtitle: string;
    risk: string;
    demo: string;
    worksWith: string;
    /** Where the app runs, shown above the headline. */
    platforms: string;
    /** The web studio link under the store badges. */
    web: string;
    /** Alternative text of the phone screenshot. */
    screen: string;
    /** "+N" after the logo row. */
    more: string;
  };
  appStore: { top: string; bottom: string; label: string };
  googlePlay: { top: string; bottom: string; label: string };
  mock: { video: string; published: string; queued: string; tomorrow: string; channels: string };
  networks: {
    heading: Plural;
    subtitle: string;
    /** Where each live network works: {web} and {phone} are lists. */
    surfaces: string;
    /** Every live network works in the iPhone app; {web} lists the web studio ones. */
    surfacesPhoneAll: string;
    surfacesEverywhere: string;
    updateTitle: string;
    updateBody: string;
    soonTitle: string;
    /** {networks} that are not open to everyone yet, said without naming a reason or another company's review; plural by their number. */
    soonReview: Plural;
    soonRest: string;
    /** Used when every closed network is one we are still testing; plural by the number of closed networks. */
    soonRestOnly: Plural;
    soonFooter: string;
    /** Text label on a "Soon" item that is not open to everyone yet (a neutral availability label, no review claim). */
    soonAwaiting: string;
    /** Text label on a "Soon" item that we are still testing. */
    soonTesting: string;
    /** What each live network accepts. The numbers repeat the limits in src/lib/autopost (a test keeps them equal). */
    limits: {
      title: string;
      /** The cap of the app itself, before any network. */
      any: string;
      /** One or two short sentences per network, without its name. */
      items: Record<LimitedNetwork, string>;
    };
  };
  how: {
    title: string;
    connectTitle: string;
    connectBody: string;
    addTitle: string;
    /** With iPhone 1.2.6: one upload for every channel, batches and a caption per network. */
    addBody: string;
    /** Until then: the web studio and the live iPhone app take one video for one channel at a time. */
    addBodySingle: string;
    timeTitle: string;
    timeBody: string;
  };
  features: {
    title: string;
    slotsTitle: string;
    slotsBody: string;
    batchTitle: string;
    batchBody: string;
    statusTitle: string;
    statusBody: string;
    captionTitle: string;
    captionBody: string;
    devicesTitle: string;
    devicesBody: string;
    /** Words inside the small illustrations. */
    demo: {
      published: string;
      queued: string;
      needsFix: string;
      fixReason: string;
      nextSlot: string;
      batchCount: string;
      captionAll: string;
      captionSample: string;
      web: string;
      phone: string;
      sameQueue: string;
    };
  };
  pricing: {
    title: string;
    period: string;
    monthly: string;
    yearly: string;
    save: string;
    recommended: string;
    perMonth: string;
    perYear: string;
    yearlyMonthly: string;
    freeTagline: string;
    soloTagline: string;
    studioTagline: string;
    channels: Plural;
    queue: Plural;
    queueUnlimited: string;
    batch: Plural;
    stats: string;
    xPosts: Plural;
    xPaid: string;
    startFree: string;
    choose: string;
    note: string;
    xLink: string;
  };
  faq: {
    title: string;
    tiktokQuestion: string;
    tiktokAnswer: string;
    bufferQuestion: string;
    /** With iPhone 1.2.6 (batches). */
    bufferAnswer: string;
    bufferAnswerSingle: string;
    bufferRare: string;
    freeQuestion: string;
    freeAnswer: string;
    trialQuestion: string;
    trialAnswer: string;
    backgroundQuestion: string;
    backgroundAnswer: string;
    whereQuestion: string;
    whereAnswer: string;
    whereDownload: string;
    accessQuestion: string;
    accessAnswer: string;
  };
  download: { title: string; scan: string; body: string; android: string; web: string; openWeb: string };
  final: { risk: string };
}
