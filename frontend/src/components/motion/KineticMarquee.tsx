const ITEMS = [
  "DETERMINISTIC RULES FIRST",
  "ZERO HALLUCINATED THRESHOLDS",
  "L1/L2 CANONICAL CACHE",
  "SPRING BOOT 4 RUNTIME",
  "SUPABASE PGVECTOR",
  "FINOPS OBSERVABILITY",
  "HUMAN-IN-THE-LOOP GATE",
];

function Band({ reverse, accent }: { reverse?: boolean; accent?: boolean }) {
  const row = (
    <div className="flex shrink-0 items-center">
      {ITEMS.map((item) => (
        <span key={item} className="flex items-center whitespace-nowrap px-6 font-mono text-[12px] tracking-[0.18em]">
          {item}
          <span className={accent ? "ml-12 text-canvas" : "ml-12 text-signal"}>✦</span>
        </span>
      ))}
    </div>
  );
  return (
    <div
      className={
        accent
          ? "flex overflow-hidden border-y border-signal bg-signal py-3 text-canvas"
          : "flex overflow-hidden border-y border-line bg-panel py-3 text-ink-dim"
      }
    >
      <div className="flex animate-marquee" style={reverse ? { animationDirection: "reverse" } : undefined}>
        {row}
        {row}
      </div>
    </div>
  );
}

/** Dual-band kinetic separator under the hero. Decorative: hidden from assistive tech. */
export function KineticMarquee() {
  return (
    <div aria-hidden className="relative -rotate-[1.2deg] select-none">
      <Band accent />
      <Band reverse />
    </div>
  );
}
