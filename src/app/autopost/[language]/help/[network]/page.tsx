import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isStudioLanguage, marketLang, productName, studioLanguages } from '../../../market-locales';
import { landingMessages } from '../../../landing-content';
import { connectsInStudio, helpCopy, helpNetworks, helpPath, isAppHelpNetwork, isHelpNetwork } from '../../../help-copy';
import { HelpShell, NetworkIcon, SupportLead, appDownloadHref, helpFocus, studioChannelsHref } from '../../../help-copy/HelpShell';
import { landingNetworks } from '../../../landing-networks';
import { statusCopy } from '../../../status-copy';
import { PUBLIC_VISITOR } from '@/lib/autopost/platform-list';
import { mastodonAppEnabled, socialEnabled, studioSocialEnabled, tiktokWebConnectOpen } from '@/lib/autopost/social/config';

type Props = { params: Promise<{ language: string; network: string }> };
export const dynamicParams = false;
/** The notes follow the network flags; a flag flipped with pm2 --update-env shows up within five minutes. */
export const revalidate = 300;
export const generateStaticParams = () => studioLanguages.flatMap(language => helpNetworks.map(network => ({ language, network })));

async function resolve(params: Props['params']) {
  const { language, network } = await params;
  if (!isStudioLanguage(language) || !isHelpNetwork(network)) notFound();
  return { lang: language, network, c: helpCopy[language], guide: helpCopy[language].networks[network] };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, network, c, guide } = await resolve(params);
  const urls = Object.fromEntries(studioLanguages.map(code => [marketLang(code), 'https://tubeforge.co' + helpPath(code, network)]));
  return { title: { absolute: guide.name + ' · ' + c.title + ' · ' + productName(lang) }, description: guide.summary,
    alternates: { canonical: urls[marketLang(lang)], languages: { ...urls, 'x-default': urls.en } } };
}

const section = 'mt-9 max-w-[70ch] border-t border-[#e4e9f1] pt-6';

export default async function HelpGuidePage({ params }: Props) {
  const { lang, network, c, guide } = await resolve(params);
  const labels = await landingMessages(lang);
  // A guide must not read as if the network were open while it is closed: the note says who can use it.
  const status = statusCopy[lang];
  // A phone app network follows the public flags the landing reads. One that was open says it is closed right now
  // (appClosed). VK (vkConfig) and OK (okConfig) have never been open to everyone, so their note says just that, in closedGuide's words.
  // The studio networks follow their studio gate (studioSocialEnabled: studioGrantConfig for Pinterest and Vimeo).
  // Mastodon's flag is ours too, so it takes appClosed's plain words.
  const note = isAppHelpNetwork(network)
    ? (landingNetworks().live.some(item => item.id === network) ? null
      : { id: 'network-closed', text: (network === 'vk' || network === 'ok' ? status.closedGuide : c.labels.appClosed).replace('{name}', guide.name) })
    : network === 'youtube' ? null
    : network === 'tiktok' && !tiktokWebConnectOpen()
      ? { id: 'tiktok-web', text: socialEnabled('tiktok', PUBLIC_VISITOR) ? status.tiktokWeb : status.tiktokPending }
      : studioSocialEnabled(network, PUBLIC_VISITOR) ? null
      : { id: 'network-closed', text: (network === 'mastodon' ? c.labels.appClosed : status.closedGuide).replace('{name}', guide.name) };
  // The phone app has a flag of its own for Mastodon (AUTOPOST_MASTODON_MOBILE_PUBLIC). Until it opens, the guide says
  // who has the network there; the line leaves by itself when the flag opens.
  const appTesters = network === 'mastodon' && !mastodonAppEnabled(PUBLIC_VISITOR) ? c.labels.appTesters.replace('{name}', guide.name) : null;
  const inStudio = connectsInStudio(network);
  return <HelpShell lang={lang} languageLabel={labels.language} supportLabel={labels.support} deleteLabel={labels.delete} pathFor={code => helpPath(code, network)}>
    <article className="mx-auto my-8 max-w-4xl rounded-3xl bg-white px-5 py-8 sm:px-12 sm:py-12">
      <a href={helpPath(lang)} className={'inline-flex min-h-11 items-center text-sm font-semibold text-[#214bbb] underline-offset-2 hover:underline ' + helpFocus}>← {c.labels.allGuides}</a>
      <div className="mt-4 flex items-center gap-4"><NetworkIcon network={network} />
        <h1 className="break-words !text-4xl font-semibold tracking-tight sm:!text-5xl">{guide.name}</h1></div>
      <p className="mt-4 max-w-[62ch] text-lg leading-relaxed text-[#334866]">{guide.summary}</p>
      {note && <p role="note" data-note={note.id} className="mt-5 max-w-[62ch] rounded-xl bg-[#fff4df] p-4 leading-relaxed text-[#5c3b00]">{note.text}</p>}

      <section className={section} aria-labelledby="need"><h2 id="need" className="!text-xl font-semibold">{c.labels.need}</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed">{guide.need.map(item => <li key={item}>{item}</li>)}
          {appTesters && <li data-note="app-testers">{appTesters}</li>}</ul></section>

      <section className={section} aria-labelledby="steps"><h2 id="steps" className="!text-xl font-semibold">{c.labels.steps}</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 leading-relaxed">{guide.steps.map(item => <li key={item}>{item}</li>)}</ol>
        <a href={inStudio ? studioChannelsHref(lang) : appDownloadHref(lang)} className={'mt-5 inline-flex min-h-11 items-center rounded-xl bg-[#2854ec] px-5 font-semibold text-white hover:bg-[#2048c6] ' + helpFocus}>{inStudio ? c.labels.openStudio : c.labels.getApp}</a></section>

      <section className={section} aria-labelledby="check"><h2 id="check" className="!text-xl font-semibold">{c.labels.check}</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed">{guide.check.map(item => <li key={item}>{item}</li>)}</ul></section>

      <section className={section} aria-labelledby="errors"><h2 id="errors" className="!text-xl font-semibold">{c.labels.errors}</h2>
        <dl className="mt-3 space-y-4">{guide.errors.map(error => <div key={error.problem} className="rounded-xl bg-[#f7f8fc] p-4">
          <dt className="font-semibold">{error.problem}</dt><dd className="mt-1 leading-relaxed text-[#334866]">{error.fix}</dd></div>)}</dl></section>

      <section className={section} aria-labelledby="disconnect"><h2 id="disconnect" className="!text-xl font-semibold">{c.labels.disconnect}</h2>
        {guide.disconnect.map(item => <p key={item} className="mt-3 leading-relaxed">{item}</p>)}</section>

      <section className={section} aria-labelledby="support"><h2 id="support" className="!text-xl font-semibold">{c.labels.support}</h2>
        <SupportLead lang={lang} text={c.labels.supportLead} />
        <ul className="mt-5 flex flex-wrap gap-2">{helpNetworks.filter(other => other !== network).map(other => <li key={other}>
          <a href={helpPath(lang, other)} className={'inline-flex min-h-11 items-center rounded-full bg-[#f2f4f8] px-4 text-sm font-semibold hover:bg-[#edf2ff] ' + helpFocus}>{c.networks[other].name}</a></li>)}</ul></section>
    </article>
  </HelpShell>;
}
