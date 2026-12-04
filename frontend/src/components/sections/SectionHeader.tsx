import { FadeUp } from "@/components/motion/MaskedReveal";

export function SectionHeader({ index, label, title, children }: {
  index: string;
  label: string;
  title: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <FadeUp className="mb-10 grid gap-6 border-t border-line pt-6 md:grid-cols-[180px_1fr] md:gap-10">
      <div className="font-mono text-[12px] tracking-[0.14em] text-ink-dim">
        <span className="text-signal">{index}</span> {"//"} {label}
      </div>
      <div className="max-w-3xl">
        <h2 className="font-display text-3xl font-bold leading-[1.05] tracking-[-0.03em] text-ink md:text-5xl">{title}</h2>
        {children && <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-ink-dim">{children}</p>}
      </div>
    </FadeUp>
  );
}
