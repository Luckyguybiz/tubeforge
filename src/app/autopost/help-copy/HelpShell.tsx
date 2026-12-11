import Image from 'next/image';
import type { ReactNode } from 'react';
import { ChevronDown, Languages } from 'lucide-react';
import { NetworkMark, nameOnlyNetworks } from '../NetworkMark';
import type { HelpNetwork } from './en-ru';
import { helpCopy, helpPath } from './index';
import { changelogPath, statusCopy, statusPath } from '../status-copy';
import { companyOperator, documentLabels, independenceNote, marketLabels, marketLang, marketPath, productDocumentPath, productName, studioLanguages,
  type StudioLanguage } from '../market-locales';
import { landingCopy } from '../landing-copy';
import { studioHref } from '../landing-model';

/** Studio link that opens straight on Channels. */
export function studioChannelsHref(lang: StudioLanguage) {
  return '/autopost/studio?view=channels' + (lang === 'en' ? '' : '&lang=' + lang);
}

/** Where the phone app is: the download block of the landing in the same language. */
export function appDownloadHref(lang: StudioLanguage) {
  return marketPath(lang) + '#download';
}

/**
 * The network logo on a tile. A network whose brand rules restrict its logo is named in words only: in a list (with
 * `name`) it gets the first letter of its name in the same tile, so the names still line up; next to its own heading
 * it gets nothing.
 */
export function NetworkIcon({ network, name }: { network: HelpNetwork; name?: string }) {
  if (nameOnlyNetworks.has(network)) {
    if (!name) return null;
    return <span aria-hidden data-letter className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#f2f4f8] text-base font-semibold text-[#526078]">
      {name.slice(0, 1).toUpperCase()}</span>;
  }
  return <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#f2f4f8]"><NetworkMark network={network} size={22} /></span>;
}

/** Words in each help text that point to the support form. */
const supportFormWords: Record<StudioLanguage, string> = {
  en: 'the support form', ru: 'форму поддержки', es: 'el formulario de soporte', 'pt-br': 'o formulário de suporte',
  de: 'das Support-Formular', fr: 'le formulaire d’assistance',
};
export const supportEmail = 'support@tubeforge.co';

/** The "still stuck?" line with the address and the support form as links. */
export function SupportLead({ lang, text }: { lang: StudioLanguage; text: string }) {
  const link = 'text-[#2049bd] underline underline-offset-2 ' + helpFocus;
  const parts: ReactNode[] = [];
  let rest = text;
  for (const [word, href] of [[supportEmail, 'mailto:' + supportEmail], [supportFormWords[lang], '/support?lang=' + lang]] as const) {
    const at = rest.indexOf(word);
    if (at < 0) continue;
    parts.push(rest.slice(0, at), <a key={href} className={link} href={href}>{word}</a>);
    rest = rest.slice(at + word.length);
  }
  parts.push(rest);
  return <p className="mt-3 leading-relaxed">{parts}</p>;
}

export const helpFocus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2854ec]';

/** Footer of the public product pages: help, status, changelog and the legal documents, in one order everywhere. */
export function ProductFooter({ lang, supportLabel, deleteLabel, operator = true }: {
  lang: StudioLanguage; supportLabel: string; deleteLabel?: string; operator?: boolean;
}) {
  return <footer className="mx-auto max-w-4xl pb-6 text-sm text-[#334866]">
    <div className="flex flex-wrap gap-x-5 gap-y-3">
      <a className={'underline ' + helpFocus} href={marketPath(lang)}>{productName(lang)}</a>
      <a className={'underline ' + helpFocus} href={helpPath(lang)}>{helpCopy[lang].title}</a>
      <a className={'underline ' + helpFocus} href={statusPath(lang)}>{statusCopy[lang].links.status}</a>
      <a className={'underline ' + helpFocus} href={changelogPath(lang)}>{statusCopy[lang].links.changelog}</a>
      <a className={'underline ' + helpFocus} href={'/support?lang=' + lang}>{supportLabel}</a>
      <a className={'underline ' + helpFocus} href={productDocumentPath(lang, 'privacy')}>{documentLabels[lang].privacy}</a>
      <a className={'underline ' + helpFocus} href={productDocumentPath(lang, 'terms')}>{documentLabels[lang].terms}</a>
      {deleteLabel && <a className={'underline ' + helpFocus} href={productDocumentPath(lang, 'delete-account')}>{deleteLabel}</a>}
    </div>
    {operator && <p className="mt-4 text-xs text-[#526078]">{companyOperator[lang]}</p>}
    <p className={(operator ? 'mt-2' : 'mt-4') + ' text-xs text-[#526078]'}>{independenceNote[lang]}</p>
  </footer>;
}

/** Header of the public product pages: the product, a way into the studio and the language menu. */
export function ProductHeader({ lang, languageLabel, pathFor }: { lang: StudioLanguage; languageLabel: string; pathFor: (code: StudioLanguage) => string }) {
  return <header className="mx-auto flex max-w-4xl items-center justify-between gap-3">
    <a href={marketPath(lang)} className={'flex min-w-0 items-center gap-3 rounded-xl font-semibold ' + helpFocus}>
      <Image src="/autopost/icon.png" width={42} height={42} alt="" className="shrink-0 rounded-xl" />
      <span className="leading-tight">{productName(lang)}</span>
    </a>
    <div className="flex shrink-0 items-center gap-2">
      <a href={studioHref(lang)} className={'inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold hover:bg-[#edf2ff] ' + helpFocus}>{landingCopy[lang].nav.login}</a>
      <details className="relative text-sm"><summary aria-label={languageLabel + ': ' + marketLabels[lang]}
        className={'flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-full border bg-white px-3 [&::-webkit-details-marker]:hidden ' + helpFocus}>
        <Languages size={17} aria-hidden /><span className="hidden sm:inline">{marketLabels[lang]}</span><ChevronDown size={15} aria-hidden /></summary>
        <nav aria-label={languageLabel} className="absolute right-0 z-10 mt-2 w-44 rounded-xl border bg-white p-2 shadow-lg">
          {studioLanguages.map(code => <a key={code} lang={marketLang(code)} hrefLang={marketLang(code)} href={pathFor(code)} aria-current={code === lang ? 'page' : undefined}
            className={'block rounded px-3 py-2 hover:bg-[#edf2ff] ' + helpFocus}>{marketLabels[code]}</a>)}
        </nav></details>
    </div>
  </header>;
}

/** Page frame shared by the help index and every network guide. */
export function HelpShell({ lang, languageLabel, supportLabel, deleteLabel, pathFor, children }: {
  lang: StudioLanguage; languageLabel: string; supportLabel: string; deleteLabel?: string; pathFor: (code: StudioLanguage) => string; children: ReactNode;
}) {
  return <main lang={marketLang(lang)} className="min-h-screen bg-[#f7f8fc] px-5 py-6 text-[#15203a] sm:px-8">
    <ProductHeader lang={lang} languageLabel={languageLabel} pathFor={pathFor} />
    {children}
    <ProductFooter lang={lang} supportLabel={supportLabel} deleteLabel={deleteLabel} />
  </main>;
}
