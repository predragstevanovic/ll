"use client";

import { useState } from "react";
import clsx from "clsx";
import { Plus, X } from "lucide-react";
import { DIETARY_TAGS } from "@/lib/rules";
import type { RuleProfile } from "@/lib/types";

const LIMITS = [
  { key: "maxSugarPer100g", label: "Sugar", max: 50, step: 0.5 },
  { key: "maxSaltPer100g", label: "Salt", max: 5, step: 0.1 },
  { key: "maxSatFatPer100g", label: "Saturated fat", max: 30, step: 0.5 },
] as const;

export function RulesPanel({ rules, onChange }: { rules: RuleProfile; onChange: (r: RuleProfile) => void }) {
  const [draft, setDraft] = useState("");

  const addExclusion = () => {
    const v = draft.trim().toLowerCase();
    if (v && !rules.excludedIngredients.includes(v)) onChange({ ...rules, excludedIngredients: [...rules.excludedIngredients, v] });
    setDraft("");
  };

  return (
    <div className="spot overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <span className="font-mono text-[11px] tracking-[0.14em] text-ink-dim">RULE PROFILE</span>
        <span className="font-mono text-[11px] text-ink-faint num" title="Changing any rule creates a new version; cached verdicts for old versions are bypassed.">
          rv:{rules.ruleVersion.toString(16).slice(0, 6)}
        </span>
      </div>

      <div className="space-y-5 p-5">
        {LIMITS.map(({ key, label, max, step }) => (
          <label key={key} className="block">
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-[14px] text-ink">{label}</span>
              <span className="font-mono text-[13px] text-signal-ink num">≤ {rules[key].toFixed(1)} g/100g</span>
            </div>
            <input
              type="range"
              min={0}
              max={max}
              step={step}
              value={rules[key]}
              onChange={(e) => onChange({ ...rules, [key]: Number(e.target.value) })}
              className="h-1 w-full cursor-pointer appearance-none rounded-full bg-line-strong accent-[var(--color-signal-ink)]"
            />
          </label>
        ))}

        <div>
          <span className="mb-2 block text-[14px] text-ink">Diet</span>
          <div className="flex flex-wrap gap-2">
            {DIETARY_TAGS.map((tag) => {
              const on = rules.dietaryTags.includes(tag);
              return (
                <button
                  key={tag}
                  aria-pressed={on}
                  onClick={() => onChange({ ...rules, dietaryTags: on ? rules.dietaryTags.filter((t) => t !== tag) : [...rules.dietaryTags, tag] })}
                  className={clsx(
                    "h-8 rounded-full border px-3.5 font-mono text-[11px] tracking-[0.08em] transition duration-300",
                    on ? "border-signal bg-signal text-carbon" : "border-line text-ink-dim hover:border-line-strong hover:text-ink",
                  )}
                >
                  {tag.replace("_", " ")}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="mb-2 block text-[14px] text-ink">Never allow</span>
          <div className="flex flex-wrap gap-2">
            {rules.excludedIngredients.map((ing) => (
              <span key={ing} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-fail/40 bg-fail/10 pl-3 pr-1.5 text-[13px] text-ink">
                {ing}
                <button
                  aria-label={`Remove ${ing}`}
                  onClick={() => onChange({ ...rules, excludedIngredients: rules.excludedIngredients.filter((x) => x !== ing) })}
                  className="p-0.5 text-ink-dim hover:text-ink"
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
            <form
              onSubmit={(e) => { e.preventDefault(); addExclusion(); }}
              className="inline-flex h-8 items-center rounded-full border border-dashed border-line-strong pl-1"
            >
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value.slice(0, 60))}
                placeholder="peanut, palm oil…"
                className="h-full w-32 bg-transparent px-2 text-[13px] text-ink placeholder:text-ink-faint focus:outline-none"
              />
              <button type="submit" aria-label="Add exclusion" className="px-2 text-ink-dim hover:text-signal-ink">
                <Plus className="size-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
