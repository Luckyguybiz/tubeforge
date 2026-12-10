"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocaleStore } from "@/stores/useLocaleStore";
import { independenceNote } from "@/app/autopost/market-locales";

/** Plain-text attribution for the YouTube API Services, without the YouTube logo. */
const youtubeApiNote: Record<string, string> = {
  en: "Uses YouTube API Services",
  ru: "Использует YouTube API Services",
  es: "Usa YouTube API Services",
  kk: "YouTube API Services пайдаланады",
};

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  const t = useLocaleStore((s) => s.t);
  const locale = useLocaleStore((s) => s.locale);

  const pathname = usePathname();
  if (pathname === "/support" || pathname === "/support/") return <>{children}</>;

  return (
    <main role="main" className="min-h-dvh bg-background text-foreground">
      <div className="tf-legal-content mx-auto max-w-2xl px-6 pt-12 pb-24">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-base font-medium text-brand-500 transition-colors hover:text-brand-400 mb-12"
        >
          <span aria-hidden>{"←"}</span>
          {t("legal.backToHome")}
        </Link>
        <article>{children}</article>
        <div className="mt-12 flex flex-col items-center gap-3">
          <p className="text-center text-xs text-muted-foreground">{youtubeApiNote[locale] ?? youtubeApiNote.en}</p>
          <p className="text-center text-xs text-muted-foreground">
            {"©"} {new Date().getFullYear()} TubeForge. {t("legal.copyright")}
          </p>
          <p className="text-center text-xs text-muted-foreground">{independenceNote[locale] ?? independenceNote.en}</p>
        </div>
      </div>
    </main>
  );
}
