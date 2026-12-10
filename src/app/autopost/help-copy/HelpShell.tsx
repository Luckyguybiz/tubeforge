import Image from 'next/image';
import type { ReactNode } from 'react';
import { NetworkMark, nameOnlyNetworks } from '../NetworkMark';
import type { HelpNetwork } from './en-ru';
import { helpCopy, helpPath } from './index';
import { changelogPath, statusCopy, statusPath } from '../status-copy';
import { companyOperator, documentLabels, independenceNote, marketLabels, marketLang, marketPath, productDocumentPath, productName, studioLanguages,
  type StudioLanguage } from '../market-locales';

/** Studio link that opens straight on Channels. */
export function studioChannelsHref(lang: StudioLanguage) {
  return '/autopost/studio?view=channels' + (lang === 'en' ? '' : '&lang=' + lang);
}

/** Where the phone app is: the download block of the landing in the same language. */
export function appDownloadHref(lang: StudioLanguage) {
  return marketPath(lang) + '#download';
}

export function NetworkIcon({ network }: { network: HelpNetwork }) {
  // A network whose brand rules restrict its logo is named by the heading next to the icon only.
  if (nameOnlyNetworks.has(network)) return null;
  return <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#f2f4f8]"><NetworkMark network={network} size={22} /></span>;
}

export const helpFocus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2854ec]';

/** Page frame shared by the help index and every network guide. */
export function HelpShell({ lang, languageLabel, supportLabel, pathFor, children }: {
  lang: StudioLanguage; languageLabel: string; supportLabel: string; pathFor: (code: StudioLanguage) => string; children: ReactNode;
}) {
  return <main lang={marketLang(lang)} className="min-h-screen bg-[#f7f8fc] px-5 py-6 text-[#15203a] sm:px-8">
    <header className="mx-auto flex max-w-4xl items-center justify-between gap-4">
      <a href={marketPath(lang)} className={'flex items-center gap-3 rounded-xl font-semibold ' + helpFocus}>
        <Image src="/autopost/icon.png" width={42} height={42} alt="" className="rounded-xl" />
        <span>{productName(lang)}</span>
      </a>
      <details className="relative text-sm"><summary className={'min-h-11 cursor-pointer content-center rounded-full border bg-white px-4 ' + helpFocus}>{marketLabels[lang]}</summary>
        <nav aria-label={languageLabel} className="absolute right-0 z-10 mt-2 w-44 rounded-xl border bg-white p-2 shadow-lg">
          {studioLanguages.map(code => <a key={code} lang={marketLang(code)} hrefLang={marketLang(code)} href={pathFor(code)} aria-current={code === lang ? 'page' : undefined}
            className={'block rounded px-3 py-2 hover:bg-[#edf2ff] ' + helpFocus}>{marketLabels[code]}</a>)}
        </nav></details>
    </header>
    {children}
    <footer className="mx-auto max-w-4xl pb-6 text-sm text-[#334866]">
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        <a className={'underline ' + helpFocus} href={marketPath(lang)}>{productName(lang)}</a>
        <a className={'underline ' + helpFocus} href={helpPath(lang)}>{helpCopy[lang].title}</a>
        <a className={'underline ' + helpFocus} href={statusPath(lang)}>{statusCopy[lang].links.status}</a>
        <a className={'underline ' + helpFocus} href={changelogPath(lang)}>{statusCopy[lang].links.changelog}</a>
        <a className={'underline ' + helpFocus} href={'/support?lang=' + lang}>{supportLabel}</a>
        <a className={'underline ' + helpFocus} href={productDocumentPath(lang, 'privacy')}>{documentLabels[lang].privacy}</a>
        <a className={'underline ' + helpFocus} href={productDocumentPath(lang, 'terms')}>{documentLabels[lang].terms}</a>
      </div>
      <p className="mt-4 text-xs text-[#526078]">{companyOperator[lang]}</p>
      <p className="mt-2 text-xs text-[#526078]">{independenceNote[lang]}</p>
    </footer>
  </main>;
}
