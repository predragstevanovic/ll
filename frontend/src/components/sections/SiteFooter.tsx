import { Wordmark } from "@/components/brand/LogoMark";

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-10 md:flex-row md:items-center md:justify-between md:px-8">
        <Wordmark />
        <p className="max-w-md text-[13px] leading-relaxed text-ink-faint">
          Information only, not medical advice. Always check the physical label, especially for allergens.
        </p>
        <p className="font-mono text-[11px] tracking-[0.08em] text-ink-faint">
          NEXT.JS · SPRING BOOT 4 · REDIS · SUPABASE · CLAUDE
        </p>
      </div>
    </footer>
  );
}
