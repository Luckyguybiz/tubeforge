const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A5BFF]';
const badge = `inline-flex h-[52px] min-w-[164px] items-center gap-2.5 rounded-[14px] bg-[#0B0D12] pl-3.5 pr-5 text-white ring-1 ring-inset ring-white/10 motion-safe:transition-opacity hover:opacity-85 ${focus}`;

const APPLE = 'M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701';

export type BadgeCopy = { top: string; bottom: string; label: string };

/** Store badges for the landing and the home page: the same size and weight, so they read as one pair. */
export function AppStoreBadge({ copy, href }: { copy: BadgeCopy; href: string }) {
  return <a href={href} aria-label={copy.label} className={badge}>
    <svg aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d={APPLE} /></svg>
    <span className="flex flex-col text-left leading-[1.1]"><span className="text-[11px]">{copy.top}</span><span className="text-[19px] font-semibold tracking-tight">{copy.bottom}</span></span>
  </a>;
}

export function GooglePlayBadge({ copy, href }: { copy: BadgeCopy; href: string }) {
  return <a href={href} aria-label={copy.label} className={badge}>
    <svg aria-hidden="true" focusable="false" width="22" height="24" viewBox="0 0 22 24">
      <path d="M1.2 1.1 11.6 12 1.2 22.9c-.4-.2-.7-.7-.7-1.3V2.4c0-.6.3-1.1.7-1.3Z" fill="#4285F4" />
      <path d="M15.2 8.3 11.6 12 1.2 1.1c.3-.2.8-.2 1.3.1l12.7 7.1Z" fill="#34A853" />
      <path d="M15.2 15.7 2.5 22.8c-.5.3-1 .3-1.3.1L11.6 12l3.6 3.7Z" fill="#EA4335" />
      <path d="m19.8 10.9-4.6-2.6L11.6 12l3.6 3.7 4.6-2.6c.9-.5.9-1.7 0-2.2Z" fill="#FBBC04" />
    </svg>
    <span className="flex flex-col text-left leading-[1.1]"><span className="text-[10px] font-medium tracking-[0.04em]">{copy.top}</span><span className="text-[19px] font-semibold tracking-tight">{copy.bottom}</span></span>
  </a>;
}
