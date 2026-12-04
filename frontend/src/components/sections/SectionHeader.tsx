export function SectionHeader({ index, label, title, children }: {
  index: string;
  label: string;
  title: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-14 max-w-3xl md:mb-20">
      <div data-reveal className="flex items-center gap-4">
        <span className="font-mono text-xs text-signal-ink">{index}</span>
        <span data-reveal className="process-line h-px w-10 bg-ink/20" />
        <span className="font-mono text-xs uppercase tracking-[0.2em] text-ink-dim">{label}</span>
      </div>
      <h2
        data-reveal
        style={{ "--d": "80ms" } as React.CSSProperties}
        className="text-gradient mt-6 font-display text-[clamp(2.2rem,5vw,4rem)] font-bold leading-[1.02] tracking-[-0.04em]"
      >
        {title}
      </h2>
      {children && (
        <p data-reveal style={{ "--d": "160ms" } as React.CSSProperties} className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-dim">
          {children}
        </p>
      )}
    </div>
  );
}
