import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isStudioLanguage, marketLang, productName, studioLanguages, type StudioLanguage } from '../../market-locales';
import { landingMessages } from '../../landing-content';
import { helpCopy, helpNetworks, helpPath } from '../../help-copy';
import { HelpShell, NetworkIcon, SupportLead, helpFocus, studioChannelsHref } from '../../help-copy/HelpShell';

type Props = { params: Promise<{ language: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => studioLanguages.map(language => ({ language }));

function language(value: string): StudioLanguage {
  if (!isStudioLanguage(value)) notFound();
  return value;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const lang = language((await params).language);
  const c = helpCopy[lang];
  const urls = Object.fromEntries(studioLanguages.map(code => [marketLang(code), 'https://tubeforge.co' + helpPath(code)]));
  return { title: { absolute: c.title + ' · ' + productName(lang) }, description: c.metaDescription,
    alternates: { canonical: urls[marketLang(lang)], languages: { ...urls, 'x-default': urls.en } } };
}

export default async function HelpIndex({ params }: Props) {
  const lang = language((await params).language);
  const [c, labels] = [helpCopy[lang], await landingMessages(lang)];
  return <HelpShell lang={lang} languageLabel={labels.language} supportLabel={labels.support} deleteLabel={labels.delete} pathFor={code => helpPath(code)}>
    <article className="mx-auto my-8 max-w-4xl rounded-3xl bg-white px-5 py-8 sm:px-12 sm:py-12">
      <h1 className="break-words !text-4xl font-semibold tracking-tight sm:!text-5xl">{c.title}</h1>
      <p className="mt-4 max-w-[62ch] text-lg leading-relaxed text-[#334866]">{c.lead}</p>
      <ul className="mt-8 grid gap-3 sm:grid-cols-2">
        {helpNetworks.map(network => <li key={network}>
          <a href={helpPath(lang, network)} className={'flex h-full items-start gap-4 rounded-2xl bg-[#f7f8fc] p-4 hover:bg-[#edf2ff] ' + helpFocus}>
            <NetworkIcon network={network} name={c.networks[network].name} />
            <span><span className="block font-semibold">{c.networks[network].name}</span>
              <span className="mt-1 block text-sm leading-relaxed text-[#526078]">{c.networks[network].summary}</span></span>
          </a>
        </li>)}
      </ul>
      <section className="mt-10 max-w-[70ch] border-t border-[#e4e9f1] pt-6">
        <h2 className="!text-xl font-semibold">{c.labels.general}</h2>
        <ul className="mt-3 list-disc space-y-3 pl-5 leading-relaxed">{c.general.map(item => <li key={item}>{item}</li>)}</ul>
      </section>
      <section className="mt-10 max-w-[70ch] border-t border-[#e4e9f1] pt-6">
        <h2 className="!text-xl font-semibold">{c.labels.support}</h2>
        <SupportLead lang={lang} text={c.labels.supportLead} />
        <a href={studioChannelsHref(lang)} className={'mt-5 inline-flex min-h-11 items-center rounded-xl bg-[#2854ec] px-5 font-semibold text-white hover:bg-[#2048c6] ' + helpFocus}>{c.labels.openStudio}</a>
      </section>
    </article>
  </HelpShell>;
}
