import { SpotlightCard } from "@/components/motion/SpotlightCard";
import { FadeUp } from "@/components/motion/MaskedReveal";
import { SectionHeader } from "./SectionHeader";

const PHASES = [
  {
    n: "01",
    title: "Extract & sanitize",
    body: "Image type is verified by magic bytes, not headers. Questions pass an injection filter. The vision model returns strict JSON with a confidence for every field.",
    meta: "InputGuardrail · structured outputs",
  },
  {
    n: "02",
    title: "Canonical cache",
    body: "A perceptual hash recognises the same jar across different photos. Verdicts are keyed by product, rule version and prompt version, and a distributed lock lets only one request call the model.",
    meta: "dHash · Redis SET NX PX · single-flight",
  },
  {
    n: "03",
    title: "Rule engine",
    body: "Plain Java decides PASS, WARN or FAIL against your thresholds, exclusions and diet. Below 0.82 confidence a human confirms the numbers before anything is locked.",
    meta: "DeterministicRuleEngine · HITL gate",
  },
  {
    n: "04",
    title: "Grounded synthesis",
    body: "A router sends simple labels to a fast model and complex ones to a reasoning model. The explanation may not contradict the verdict; if it tries, it is replaced.",
    meta: "QueryRouter · output invariants",
  },
];

export function HarnessPhases() {
  return (
    <section id="harness" className="mx-auto max-w-7xl px-5 py-24 md:px-8">
      <SectionHeader index="04" label="HOW THE HARNESS WORKS" title={<>The model is a component,<br className="hidden md:block" /> not the decision-maker.</>}>
        Every model call runs inside a deterministic control plane. These four phases run, in order, on every scan.
      </SectionHeader>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        {PHASES.map((p, i) => (
          <FadeUp key={p.n} delay={i * 0.08}>
            <SpotlightCard className="h-full p-6">
              <div className="font-mono text-[44px] font-medium leading-none text-signal num">{p.n}</div>
              <h3 className="mt-8 font-display text-xl font-bold tracking-[-0.02em] text-ink">{p.title}</h3>
              <p className="mt-3 text-[14px] leading-relaxed text-ink-dim">{p.body}</p>
              <p className="mt-6 border-t border-line pt-4 font-mono text-[11px] text-ink-faint">{p.meta}</p>
            </SpotlightCard>
          </FadeUp>
        ))}
      </div>
    </section>
  );
}
