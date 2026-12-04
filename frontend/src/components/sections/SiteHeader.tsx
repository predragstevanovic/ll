import { Wordmark } from "@/components/brand/LogoMark";
import { apiConfigured } from "@/lib/api";

const NAV = [
  ["01", "Scanner", "#scanner"],
  ["02", "Verdict", "#verdict"],
  ["03", "Telemetry", "#telemetry"],
  ["04", "Harness", "#harness"],
] as const;

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas/75 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 md:px-8">
        <a href="#top" aria-label="LabelLens home"><Wordmark /></a>
        <nav className="hidden items-center gap-8 md:flex">
          {NAV.map(([n, label, href]) => (
            <a key={href} href={href} className="font-mono text-[12px] tracking-[0.08em] text-ink-dim transition hover:text-ink">
              <span className="text-ink-faint">{n}</span> {label}
            </a>
          ))}
        </nav>
        <span className="flex items-center gap-2 font-mono text-[11px] tracking-[0.1em] text-ink-dim">
          <span className={apiConfigured ? "size-1.5 animate-pulse rounded-full bg-pass" : "size-1.5 rounded-full bg-warn"} />
          {apiConfigured ? "LIVE" : "DEMO"}
        </span>
      </div>
    </header>
  );
}
