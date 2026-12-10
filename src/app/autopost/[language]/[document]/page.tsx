import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { companyOperator, independenceNote, instagramDataController, isStudioLanguage, legalDocuments, marketLabels, marketLang, marketPath, productDocumentPath, productName, studioLanguages,
  type ProductDocument, type StudioLanguage } from '../../market-locales';
import { landingMessages } from '../../landing-content';

const load = {
  en: () => import('../../legal-copy/en.json'), ru: () => import('../../legal-copy/ru.json'),
  es: () => import('../../legal-copy/es.json'), 'pt-br': () => import('../../legal-copy/pt-br.json'),
  de: () => import('../../legal-copy/de.json'), fr: () => import('../../legal-copy/fr.json'),
};
type Props = { params: Promise<{ language: string; document: string }> };
/** Privacy sections shown on the deletion page: "How to delete your account" and "How long we keep data". */
const DELETION_SECTION = 10;
const RETENTION_SECTION = 9;
export const dynamicParams = false;
export const generateStaticParams = () => studioLanguages.flatMap(language => legalDocuments.map(document => ({ language, document })));
function validDocument(value: string): value is ProductDocument {
  return legalDocuments.some(doc => doc === value);
}
async function content(params: Props['params']) {
  const { language, document } = await params;
  if (!isStudioLanguage(language) || !validDocument(document)) notFound();
  const [{default: texts}, labels] = await Promise.all([load[language](), landingMessages(language)]);
  const copy = document === 'terms' ? texts.terms : texts.privacy;
  // The deletion page uses the same steps and retention terms as the mobile policy.
  const sections = document === 'delete-account' ? [copy.sections[DELETION_SECTION], copy.sections[RETENTION_SECTION]] : copy.sections;
  return { language, document, copy, sections, labels,
    heading: document === 'delete-account' ? labels.delete : copy.title };
}
function alternates(lang: StudioLanguage, doc: ProductDocument) {
  const urls = Object.fromEntries(studioLanguages.map(code => [marketLang(code), 'https://tubeforge.co' + productDocumentPath(code, doc)]));
  return { canonical: urls[marketLang(lang)], languages: { ...urls, 'x-default': urls.en } };
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { language, document, copy, heading, sections } = await content(params);
  const description = document === 'delete-account' ? sections[0].heading + '. ' + heading + '. ' + productName(language) + '.' : copy.lead[0];
  return { title: { absolute: heading + ' | ' + productName(language) }, description, alternates: alternates(language,document) };
}
export default async function ProductLegalPage({ params }: Props) {
  const { language, document, copy, sections, labels, heading } = await content(params);
  const focus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2854ec]';
  return <main lang={marketLang(language)} className="min-h-screen bg-[#f7f8fc] px-5 py-6 text-[#15203a] sm:px-8">
    <header className="mx-auto flex max-w-4xl items-center justify-between gap-4">
      <a href={marketPath(language)} className={'flex items-center gap-3 rounded-xl font-semibold '+focus}>
        <Image src="/autopost/icon.png" width={42} height={42} alt="" className="rounded-xl" />
        <span>{productName(language)}</span>
      </a>
      <details className="relative text-sm"><summary className={'min-h-11 cursor-pointer content-center rounded-full border bg-white px-4 '+focus}>{marketLabels[language]}</summary>
        <nav aria-label={labels.language} className="absolute right-0 z-10 mt-2 w-44 rounded-xl border bg-white p-2 shadow-lg">
          {studioLanguages.map(code=><a key={code} lang={marketLang(code)} hrefLang={marketLang(code)} href={productDocumentPath(code,document)} aria-current={code===language?'page':undefined}
            className={'block rounded px-3 py-2 hover:bg-[#edf2ff] '+focus}>{marketLabels[code]}</a>)}
        </nav></details>
    </header>
    <article className="mx-auto my-8 max-w-4xl rounded-3xl bg-white px-5 py-8 sm:px-12 sm:py-12">
      <h1 className="break-words !text-4xl font-semibold tracking-tight sm:!text-5xl">{heading}</h1>
      <p className="mt-4 text-sm text-[#526078]">{copy.revision}</p>
      {document === 'privacy' && <p className="mt-4 leading-relaxed">{instagramDataController[language]}</p>}
      <p className="mt-4 leading-relaxed">{companyOperator[language]}</p>
      {document === 'delete-account' && <a href={'/support?lang=' + language + '&topic=delete-account'}
        className={'mt-6 inline-flex min-h-11 items-center rounded-xl bg-[#2854ec] px-5 font-semibold text-white hover:bg-[#2048c6] ' + focus}>{labels.requestDeletion}</a>}
      {document !== 'delete-account' && copy.lead.map(p=><p key={p} className="mt-5 max-w-[70ch] leading-relaxed">{p}</p>)}
      {sections.map(section=><section key={section.heading} className="mt-9 max-w-[70ch] border-t border-[#e4e9f1] pt-6">
        <h2 className="!text-xl font-semibold">{section.heading}</h2>
        {section.blocks.map((block,i)=>{
          if ('text' in block) return <p key={i} className="mt-3 leading-relaxed">{block.text}</p>;
          if (block.kind==='links') return <ul key={i} className="mt-3 grid gap-2">{block.items?.map(item=>typeof item!=='string' && <li key={item.url}><a className={'break-words text-[#2049bd] underline underline-offset-2 '+focus} href={item.url}>{item.label}</a></li>)}</ul>;
          return <ul key={i} className="mt-3 list-disc space-y-2 pl-5 leading-relaxed">{block.items?.map(item=>typeof item==='string' && <li key={item}>{item}</li>)}</ul>;
        })}
      </section>)}
    </article>
    <footer className="mx-auto max-w-4xl pb-6 text-sm text-[#334866]">
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        <a className={'underline '+focus} href={marketPath(language)}>{productName(language)}</a>
        <a className={'underline '+focus} href={'/support?lang='+language}>{labels.support}</a>
      </div>
      <p className="mt-4 text-xs text-[#526078]">{independenceNote[language]}</p>
    </footer>
  </main>;
}
