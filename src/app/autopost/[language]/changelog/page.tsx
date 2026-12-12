import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isStudioLanguage, marketLang, productName, studioLanguages, type StudioLanguage } from '../../market-locales';
import { landingMessages } from '../../landing-content';
import { helpCopy, helpPath } from '../../help-copy';
import { HelpShell, helpFocus } from '../../help-copy/HelpShell';
import { changelog, changelogPath, releaseDate, statusCopy, statusPath } from '../../status-copy';

type Props = { params: Promise<{ language: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => studioLanguages.map(language => ({ language }));

function language(value: string): StudioLanguage {
  if (!isStudioLanguage(value)) notFound();
  return value;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const lang = language((await params).language);
  const c = statusCopy[lang];
  const urls = Object.fromEntries(studioLanguages.map(code => [marketLang(code), 'https://tubeforge.co' + changelogPath(code)]));
  return { title: { absolute: c.changelogTitle + ' · ' + productName(lang) }, description: c.changelogMeta,
    alternates: { canonical: urls[marketLang(lang)], languages: { ...urls, 'x-default': urls.en } } };
}

export default async function ChangelogPage({ params }: Props) {
  const lang = language((await params).language);
  const [c, labels] = [statusCopy[lang], await landingMessages(lang)];
  return <HelpShell lang={lang} languageLabel={labels.language} supportLabel={labels.support} deleteLabel={labels.delete} pathFor={code => changelogPath(code)}>
    <article className="mx-auto my-8 max-w-4xl rounded-3xl bg-white px-5 py-8 sm:px-12 sm:py-12">
      <h1 className="break-words !text-4xl font-semibold tracking-tight sm:!text-5xl">{c.changelogTitle}</h1>
      <p className="mt-4 max-w-[62ch] text-lg leading-relaxed text-[#334866]">{c.changelogLead}</p>
      <ol className="mt-8">
        {changelog.map(entry => <li key={entry.date} id={entry.date} className="grid gap-2 border-t border-[#e4e9f1] py-6 sm:grid-cols-[11rem_1fr] sm:gap-6">
          <h2 className="!text-base font-semibold text-[#334866]"><time dateTime={entry.date}>{releaseDate(lang, entry.date)}</time></h2>
          <ul className="list-disc space-y-2 pl-5 leading-relaxed">{entry.items[lang].map(item => <li key={item}>{item}</li>)}</ul>
        </li>)}
      </ol>
      <nav className="mt-4 flex flex-wrap gap-3 border-t border-[#e4e9f1] pt-6" aria-label={c.changelogTitle}>
        <a href={statusPath(lang)} className={'inline-flex min-h-11 items-center rounded-xl bg-[#f2f4f8] px-4 font-medium hover:bg-[#edf2ff] ' + helpFocus}>{c.links.status}</a>
        <a href={helpPath(lang)} className={'inline-flex min-h-11 items-center rounded-xl bg-[#f2f4f8] px-4 font-medium hover:bg-[#edf2ff] ' + helpFocus}>{helpCopy[lang].title}</a>
      </nav>
    </article>
  </HelpShell>;
}
