import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isStudioLanguage, marketLang, productName, studioLanguages, type StudioLanguage } from '../../market-locales';
import { landingMessages } from '../../landing-content';
import { helpCopy, helpPath } from '../../help-copy';
import { HelpShell, helpFocus } from '../../help-copy/HelpShell';
import { NetworkMark, nameOnlyNetworks } from '../../NetworkMark';
import { changelogPath, statusCopy, statusPath } from '../../status-copy';
import { DELIVERY_PERCENT_FROM, deliveryTold, serviceHealth, type DeliveryHealth, type DeliveryNote, type HealthState } from '../../status-copy/health';

type Props = { params: Promise<{ language: string }> };
/** Live checks: rendered per request, the checks themselves are shared for a minute (serviceHealth). */
export const dynamic = 'force-dynamic';

function language(value: string): StudioLanguage {
  if (!isStudioLanguage(value)) notFound();
  return value;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const lang = language((await params).language);
  const c = statusCopy[lang];
  const urls = Object.fromEntries(studioLanguages.map(code => [marketLang(code), 'https://tubeforge.co' + statusPath(code)]));
  return { title: { absolute: c.statusTitle + ' · ' + productName(lang) }, description: c.statusMeta,
    alternates: { canonical: urls[marketLang(lang)], languages: { ...urls, 'x-default': urls.en } } };
}

const tone: Record<HealthState, { dot: string; text: string }> = {
  operational: { dot: 'bg-[#1a7f4b]', text: 'text-[#14653b]' },
  delayed: { dot: 'bg-[#c26a00]', text: 'text-[#8a4b00]' },
  down: { dot: 'bg-[#c62828]', text: 'text-[#a11d1d]' },
};

function State({ state, label }: { state: HealthState; label: string }) {
  return <span className={'inline-flex shrink-0 items-center gap-2 text-sm font-medium ' + tone[state].text}>
    <span aria-hidden className={'size-2.5 rounded-full ' + tone[state].dot} />{label}
  </span>;
}

const fill = (text: string, key: string, value: string) => text.split('{' + key + '}').join(value);

export default async function StatusPage({ params }: Props) {
  const lang = language((await params).language);
  const [c, labels, health] = [statusCopy[lang], await landingMessages(lang), await serviceHealth()];
  const overall: HealthState = [health.site, health.queue, ...health.networks.map(n => n.state)]
    .reduce<HealthState>((worst, s) => s === 'down' || worst === 'down' ? 'down' : s === 'delayed' || worst === 'delayed' ? 'delayed' : 'operational', 'operational');
  const time = new Intl.DateTimeFormat(marketLang(lang), { timeStyle: 'short', timeZone: 'UTC', hourCycle: 'h23' }).format(health.checkedAt);
  const list = new Intl.ListFormat(marketLang(lang), { type: 'conjunction' });
  const row = 'flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-4';
  const percent = new Intl.NumberFormat(marketLang(lang), { style: 'percent', maximumFractionDigits: 1 });
  const result = (note: DeliveryNote) => note.kind === 'share' ? fill(c.delivery.share, 'share', percent.format(note.share)) : note.kind === 'none' ? '' : c.delivery[note.kind];
  const period = (label: string, note: DeliveryNote) => fill(fill(c.delivery.line, 'period', label), 'result', result(note));
  /**
   * Publishing results of the last day and week; nothing when we hold no results (see NetworkHealth.delivery) or the
   * week gives nothing to tell (see deliveryTold). A week without a failed post covers its last day, and a day without
   * posts has nothing to add: the week is then shown alone. The line sits under the row (basis-full), which keeps the
   * state label beside the name on a phone.
   */
  const delivered = (d: DeliveryHealth | null, whole: boolean, indent = '') => d && deliveryTold(d.week, whole) && <span data-delivery={d.day.kind + ' ' + d.week.kind} className={'basis-full text-sm text-[#526078] ' + indent}>
    {(d.week.kind === 'clean' || d.day.kind === 'none' ? '' : period(c.delivery.day, d.day) + ' · ') + period(c.delivery.week, d.week)}</span>;
  const anyDelivery = (health.delivery !== null && deliveryTold(health.delivery.week, true))
    || health.networks.some(n => n.delivery !== null && deliveryTold(n.delivery.week, false));

  return <HelpShell lang={lang} languageLabel={labels.language} supportLabel={labels.support} deleteLabel={labels.delete} pathFor={code => statusPath(code)}>
    <article className="mx-auto my-8 max-w-4xl rounded-3xl bg-white px-5 py-8 sm:px-12 sm:py-12">
      <h1 className="break-words !text-4xl font-semibold tracking-tight sm:!text-5xl">{c.statusTitle}</h1>
      <p className="mt-4 max-w-[62ch] text-lg leading-relaxed text-[#334866]">{c.statusLead}</p>

      <div role="status" data-overall={overall} className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#f7f8fc] px-5 py-4">
        <State state={overall} label={overall === 'operational' ? c.allOk : c.someIssues} />
        <span className="text-sm text-[#526078]"><time dateTime={health.checkedAt.toISOString()}>{fill(c.checked, 'time', time)}</time></span>
      </div>

      <section className="mt-10" aria-labelledby="product">
        <h2 id="product" className="!text-xl font-semibold">{productName(lang)}</h2>
        <ul className="mt-2 divide-y divide-[#e4e9f1]">
          <li className={row} data-component="site"><span className="font-medium">{c.components.site}</span><State state={health.site} label={c.states[health.site]} /></li>
          <li className={row} data-component="queue">
            <span><span className="block font-medium">{c.components.queue}</span>
              {health.queue === 'delayed' && <span className="mt-1 block text-sm text-[#526078]">{c.details.queueDelayed}</span>}</span>
            <State state={health.queue} label={c.states[health.queue]} />
            {delivered(health.delivery, true)}
          </li>
        </ul>
      </section>

      <section className="mt-10" aria-labelledby="networks">
        <h2 id="networks" className="!text-xl font-semibold">{c.networks}</h2>
        <ul className="mt-2 divide-y divide-[#e4e9f1]">
          {health.networks.map(n => <li key={n.id} className={row} data-network={n.id}>
            <span className="flex min-w-0 items-start gap-3">
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#f2f4f8] text-sm font-semibold text-[#526078]">{nameOnlyNetworks.has(n.id) ? n.name.slice(0, 1).toUpperCase() : <NetworkMark network={n.id} size={18} />}</span>
              <span><span className="block font-medium">{n.name}</span>
                <span className="block text-sm text-[#526078]">{[n.web && c.where.web, n.app && c.where.app].filter(Boolean).join(' · ')}</span>
                {n.state !== 'operational' && <span className="mt-1 block text-sm text-[#526078]">{fill(n.state === 'down' ? c.details.networkDown : c.details.networkDelayed, 'name', n.name)}</span>}</span>
            </span>
            <State state={n.state} label={c.states[n.state]} />
            {delivered(n.delivery, false, 'pl-12')}
          </li>)}
        </ul>
        {health.waiting.length > 0 && <p className="mt-4 max-w-[70ch] text-sm leading-relaxed text-[#526078]">{fill(c.reviewWaiting, 'names', list.format(health.waiting))}</p>}
        {anyDelivery && <p data-delivery-note className="mt-4 max-w-[70ch] text-sm leading-relaxed text-[#526078]">{fill(c.delivery.note, 'count', String(DELIVERY_PERCENT_FROM))}</p>}
      </section>

      {health.tiktokWebPending && <section className="mt-10 max-w-[70ch] border-t border-[#e4e9f1] pt-6" aria-labelledby="notices">
        <h2 id="notices" className="!text-xl font-semibold">{c.notices}</h2>
        <p className="mt-3 leading-relaxed">{c.tiktokWeb}</p>
      </section>}

      <nav className="mt-10 flex flex-wrap gap-3 border-t border-[#e4e9f1] pt-6" aria-label={c.statusTitle}>
        <a href={changelogPath(lang)} className={'inline-flex min-h-11 items-center rounded-xl bg-[#f2f4f8] px-4 font-medium hover:bg-[#edf2ff] ' + helpFocus}>{c.links.changelog}</a>
        <a href={helpPath(lang)} className={'inline-flex min-h-11 items-center rounded-xl bg-[#f2f4f8] px-4 font-medium hover:bg-[#edf2ff] ' + helpFocus}>{helpCopy[lang].title}</a>
      </nav>
    </article>
  </HelpShell>;
}
