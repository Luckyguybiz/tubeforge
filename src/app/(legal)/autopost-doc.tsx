import type { AutopostLegalCopy } from './autopost-copy';

export function AutopostDoc({ copy }: { copy: AutopostLegalCopy }) {
  return (
    <section id="autopost" className="mb-12 scroll-mt-24 border-b border-border pb-8">
      <p className="mb-4 text-sm">
        <a href="#autopost-ru" lang="ru" className="text-brand-500 underline">
          Читать по-русски
        </a>
      </p>
      {(['en', 'ru'] as const).map((lang) => {
        const doc = copy[lang];
        return (
          <section key={lang} id={`autopost-${lang}`} lang={lang} className="mb-9 scroll-mt-24">
            <h2 className="mb-2 text-xl font-bold tracking-tight">{doc.title}</h2>
            <p className="mb-5 text-xs text-muted-foreground">{doc.revision}</p>
            {doc.sections.map((section) => (
              <div key={section.heading} className="mb-5 text-sm leading-relaxed">
                <h3 className="mb-2 font-semibold">{section.heading}</h3>
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph} className="mb-2 text-muted-foreground">{paragraph}</p>
                ))}
                {section.links ? (
                  <ul className="list-disc pl-5">
                    {section.links.map(({ href, label }) => (
                      <li key={href}>
                        <a href={href} className="text-brand-500 underline">{label}</a>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </section>
        );
      })}
    </section>
  );
}
