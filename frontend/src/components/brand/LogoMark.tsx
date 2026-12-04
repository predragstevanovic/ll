import clsx from "clsx";

/** Vector redraw of the LabelLens mark. `draw` animates brackets → lines → dot. */
export function LogoMark({ size = 28, className, draw }: { size?: number; className?: string; draw?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden className={clsx(draw && "draw", className)}>
      <path d="M4 14V4h10M34 4h10v10M4 34v10h10M44 34v10H34" stroke="currentColor" strokeWidth="3.2" />
      <rect x="11" y="14" width="17" height="3.4" fill="currentColor" />
      <rect x="20" y="21.5" width="15" height="3.4" fill="currentColor" />
      <rect x="11" y="29" width="15" height="3.4" fill="currentColor" />
      <circle cx="34" cy="35" r="3.6" fill="var(--color-signal)" />
    </svg>
  );
}

/** `compact`: only the mark on narrow phones, so the header has room for the account button. */
export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5 text-ink">
      <LogoMark size={26} />
      <span className={clsx("font-display text-[17px] font-bold tracking-[-0.03em]", compact && "hidden min-[420px]:inline")}>
        LabelLens<span className="text-signal-ink">.</span>
      </span>
    </span>
  );
}
