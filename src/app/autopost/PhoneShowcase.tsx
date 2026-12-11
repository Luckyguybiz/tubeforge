import Image from 'next/image';
import type { CSSProperties } from 'react';
import { NetworkMark, nameOnlyNetworks } from './NetworkMark';
import type { LandingNetwork } from './landing-networks';

export type ShowcaseCard = {
  network: LandingNetwork;
  name: string;
  /** The status line, such as "Published · 10:00". */
  text: string;
  status: 'published' | 'queued';
  /** For a queued post: the line it turns into once it goes out, so the card shows the post being published. */
  then?: string;
};

/**
 * Where each card sits, measured from the phone: two cards up to 1280 px, where the phone column is narrow,
 * five on a wider screen.
 */
const spots = [
  // The left cards stay clear of the text column; the right ones end at most 150 px past the phone, inside a 1280 px window.
  'block -left-[58px] top-[19%] sm:-left-[150px] lg:-left-[92px] lg:top-[13%] xl:-left-[128px]',
  'block -right-[58px] top-[49%] sm:-right-[150px] lg:-right-[96px] lg:top-[5%] xl:-right-[140px]',
  'hidden xl:block xl:-left-[150px] xl:top-[55%]',
  'hidden xl:block xl:-right-[124px] xl:top-[33%]',
  'hidden xl:block xl:-right-[150px] xl:top-[70%]',
];

/**
 * The phone app on an iPhone with publishing updates around it, the way an app page shows a product. The screen is a real
 * screenshot at full resolution, so it stays sharp on any display; the frame and the cards are drawn in CSS. The cards
 * come in one by one and float, and a queued post turns into a published one. With reduced motion they only fade.
 */
export function PhoneShowcase({ screen, alt, cards }: { screen: string; alt: string; cards: ShowcaseCard[] }) {
  return <figure className="relative mx-auto w-full">
    <div aria-hidden className="pointer-events-none absolute -inset-x-8 inset-y-0 bg-[radial-gradient(50%_46%_at_50%_46%,rgba(42,91,255,0.12),rgba(42,91,255,0)_72%)]" />
    <div className="relative mx-auto w-[236px] sm:w-[272px] lg:w-[280px]">
      {/* Side buttons */}
      <span aria-hidden className="absolute -left-[3px] top-[17%] h-[5%] w-[3px] rounded-l bg-[#2A2D35]" />
      <span aria-hidden className="absolute -left-[3px] top-[25%] h-[9%] w-[3px] rounded-l bg-[#2A2D35]" />
      <span aria-hidden className="absolute -left-[3px] top-[36%] h-[9%] w-[3px] rounded-l bg-[#2A2D35]" />
      <span aria-hidden className="absolute -right-[3px] top-[28%] h-[13%] w-[3px] rounded-r bg-[#2A2D35]" />
      <div className="rounded-[42px] bg-[#0E1015] p-[8px] shadow-[0_40px_80px_-30px_rgba(14,22,48,0.45),0_18px_36px_-18px_rgba(14,22,48,0.35)] ring-1 ring-black/10 sm:rounded-[48px] sm:p-[9px] lg:rounded-[50px] lg:p-[10px]">
        <div className="relative aspect-[1206/2622] overflow-hidden rounded-[34px] bg-[#F2F2F7] sm:rounded-[39px] lg:rounded-[40px]">
          <Image src={screen} alt={alt} fill priority sizes="(min-width: 1024px) 260px, (min-width: 640px) 254px, 220px" className="object-cover" />
        </div>
      </div>
      <div aria-hidden>
        {cards.slice(0, spots.length).map((card, index) => <div key={card.network}
          className={`ap-card absolute z-10 ${spots[index]}`} style={{ '--ap-delay': `${0.25 + index * 0.35}s`, '--ap-float': `${index * -1.3}s` } as CSSProperties}>
          <div className="ap-float flex w-max max-w-[208px] items-center gap-2.5 rounded-2xl bg-white/95 px-3 py-2.5 shadow-[0_1px_2px_rgba(14,22,48,0.06),0_14px_32px_-14px_rgba(14,22,48,0.3)] ring-1 ring-[#E8EAF0] backdrop-blur sm:max-w-[240px] sm:gap-3 sm:px-3.5 sm:py-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-[#F4F5F8] sm:size-9 sm:rounded-xl">
              {nameOnlyNetworks.has(card.network) ? <span className="text-xs font-bold text-[#3D4352]">{card.name.slice(0, 1)}</span> : <NetworkMark network={card.network} size={18} />}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold leading-tight text-[#0B0D12] sm:text-[14px]">{card.name}</span>
              {/* Both status lines share one cell, so the card is as wide as the longer one and nothing jumps when it changes. */}
              <span className="mt-0.5 grid text-[12px] leading-[18px] text-[#4A5161] tabular-nums sm:text-[12.5px]">
                <Status tone={card.status} text={card.text} className={card.then ? 'ap-flip-out' : ''} />
                {card.then && <Status tone="published" text={card.then} className="ap-flip-in" />}
              </span>
            </span>
          </div>
        </div>)}
      </div>
    </div>
  </figure>;
}

function Status({ tone, text, className }: { tone: 'published' | 'queued'; text: string; className: string }) {
  return <span className={`col-start-1 row-start-1 flex min-w-0 items-center gap-1.5 whitespace-nowrap ${className}`}>
    <span className={`inline-block size-[7px] shrink-0 rounded-full ${tone === 'published' ? 'bg-[#16A34A]' : 'bg-[#9AA1AE]'}`} /><span className="truncate">{text}</span>
  </span>;
}
