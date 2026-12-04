"use client";

import { useState } from "react";
import { useT, type Key } from "@/lib/i18n";
import clsx from "clsx";
import { Plus, X } from "lucide-react";
import { COUNTRIES, setCountry, useCountry } from "@/lib/country";
import { ALLERGENS, AVOID, DIETARY_TAGS, PRESETS, presetActive } from "@/lib/rules";
import type { RuleProfile } from "@/lib/types";

const LIMITS = [
  { key: "maxSugarPer100g", label: "nut.MAX_SUGAR", max: 50, step: 0.5 },
  { key: "maxSaltPer100g", label: "nut.MAX_SALT", max: 5, step: 0.1 },
  { key: "maxSatFatPer100g", label: "nut.MAX_SAT_FAT", max: 30, step: 0.5 },
] as const;

export function RulesPanel({ rules, onChange }: { rules: RuleProfile; onChange: (r: RuleProfile) => void }) {
  const [draft, setDraft] = useState("");
  const { t } = useT();
  const country = useCountry();
  const guideline = PRESETS.find((p) => p.id === country.guideline);

  const addExclusion = () => {
    const v = draft.trim().toLowerCase();
    if (v && !rules.excludedIngredients.includes(v)) onChange({ ...rules, excludedIngredients: [...rules.excludedIngredients, v] });
    setDraft("");
  };

  return (
    <div className="spot overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <span className="font-mono text-[11px] tracking-[0.14em] text-ink-dim">{t("rp.title")}</span>
        <span className="font-mono text-[11px] text-ink-faint num" title={t("rp.version")}>
          rv:{rules.ruleVersion.toString(16).slice(0, 6)}
        </span>
      </div>

      <div className="space-y-5 p-5">
        <div>
          <label className="flex items-center justify-between gap-3">
            <span className="text-[14px] text-ink">{t("rp.country")}</span>
            <select
              value={country.code}
              onChange={(e) => setCountry(e.target.value)}
              className="h-9 max-w-[60%] rounded-full border border-line bg-canvas px-3 text-[13px] text-ink focus:border-signal focus:outline-none"
            >
              {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name}</option>)}
            </select>
          </label>
          <p className="mt-1.5 text-[12px] leading-snug text-ink-faint">{t("rp.countryHint")}</p>
          {guideline && guideline.id !== "balanced" && !presetActive(guideline, rules) && (
            <button onClick={() => onChange({ ...rules, ...guideline.patch })} className="mt-2 text-[13px] text-signal-ink underline-offset-4 hover:underline">
              {t("rp.applyGuideline", { g: t(`preset.${guideline.id}` as Key) })} →
            </button>
          )}
        </div>

        <div>
          <span className="mb-2 block text-[14px] text-ink">{t("rp.quick")}</span>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => {
              const on = presetActive(p, rules);
              return (
                <button
                  key={p.id}
                  title={t(`preset.${p.id}.hint` as Key)}
                  aria-pressed={on}
                  onClick={() => onChange({ ...rules, ...p.patch })}
                  className={clsx(
                    "h-8 rounded-full border px-3.5 text-[13px] transition duration-300",
                    on ? "border-ink bg-ink text-canvas" : "border-line text-ink-dim hover:border-line-strong hover:text-ink",
                  )}
                >
                  {t(`preset.${p.id}` as Key)}
                </button>
              );
            })}
          </div>
        </div>

        {LIMITS.map(({ key, label, max, step }) => (
          <label key={key} className="block">
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-[14px] text-ink">{t(label)}</span>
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

        <div className="block">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-[14px] text-ink">{t("rp.fat")}</span>
            {rules.maxFatPer100g == null ? (
              <button onClick={() => onChange({ ...rules, maxFatPer100g: 17.5 })} className="font-mono text-[12px] text-ink-faint underline-offset-4 hover:text-ink hover:underline">
                {t("rp.fatOff")} · {t("rp.fatOn")}
              </button>
            ) : (
              <span className="flex items-center gap-2">
                <span className="font-mono text-[13px] text-signal-ink num">≤ {rules.maxFatPer100g.toFixed(1)} g/100g</span>
                <button aria-label={t("rp.remove", { x: t("rp.fat") })} onClick={() => onChange({ ...rules, maxFatPer100g: null })} className="text-ink-faint hover:text-ink">
                  <X className="size-3.5" />
                </button>
              </span>
            )}
          </div>
          {rules.maxFatPer100g != null && (
            <input
              type="range"
              min={0}
              max={60}
              step={0.5}
              aria-label={t("rp.fat")}
              value={rules.maxFatPer100g}
              onChange={(e) => onChange({ ...rules, maxFatPer100g: Number(e.target.value) })}
              className="h-1 w-full cursor-pointer appearance-none rounded-full bg-line-strong accent-[var(--color-signal-ink)]"
            />
          )}
        </div>

        {rules.maxNutriScore && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-[14px] text-ink">{t("rp.nutri", { g: rules.maxNutriScore.toUpperCase() })}</span>
            <span className="flex items-center gap-1">
              {(["a", "b", "c", "d"] as const).map((g) => (
                <button key={g} onClick={() => onChange({ ...rules, maxNutriScore: g })} aria-pressed={rules.maxNutriScore === g} className={clsx("size-7 rounded-full border font-mono text-[12px] uppercase transition", rules.maxNutriScore === g ? "border-signal bg-signal text-carbon" : "border-line text-ink-dim hover:text-ink")}>{g}</button>
              ))}
              <button aria-label={t("rp.remove", { x: "Nutri-Score" })} onClick={() => onChange({ ...rules, maxNutriScore: null })} className="ml-1 text-ink-faint hover:text-ink"><X className="size-3.5" /></button>
            </span>
          </div>
        )}

        <div>
          <span className="mb-2 block text-[14px] text-ink">{t("rp.avoid")}</span>
          <div className="flex flex-wrap gap-1.5">
            {AVOID.map((id) => {
              const on = rules.avoid.includes(id);
              return (
                <button
                  key={id}
                  aria-pressed={on}
                  onClick={() => onChange({ ...rules, avoid: on ? rules.avoid.filter((x) => x !== id) : [...rules.avoid, id] })}
                  className={clsx(
                    "h-7 rounded-full border px-3 text-[12px] transition duration-300",
                    on ? "border-warn bg-warn text-carbon" : "border-line text-ink-dim hover:border-line-strong hover:text-ink",
                  )}
                >
                  {t(`avoid.${id}`)}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="mb-2 block text-[14px] text-ink">{t("rp.diet")}</span>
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
                  {t(`diet.${tag}`)}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="mb-2 flex items-baseline justify-between text-[14px] text-ink">
            {t("rp.allergies")}
            <span className="font-mono text-[11px] text-ink-faint">{rules.allergens.length ? t("rp.selected", { n: rules.allergens.length }) : "EU 14"}</span>
          </span>
          <div className="flex flex-wrap gap-1.5">
            {ALLERGENS.map((a) => {
              const on = rules.allergens.includes(a.id);
              return (
                <button
                  key={a.id}
                  aria-pressed={on}
                  onClick={() => onChange({ ...rules, allergens: on ? rules.allergens.filter((x) => x !== a.id) : [...rules.allergens, a.id] })}
                  className={clsx(
                    "h-7 rounded-full border px-3 text-[12px] transition duration-300",
                    on ? "border-fail bg-fail text-white" : "border-line text-ink-dim hover:border-line-strong hover:text-ink",
                  )}
                >
                  {t(`allergen.${a.id}`)}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[12px] text-ink-faint">{t("rp.allergyHint")}</p>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-4">
          <span>
            <span className="block text-[14px] text-ink">{t("rp.upf")}</span>
            <span className="block text-[12px] text-ink-faint">{t("rp.upfHint")}</span>
          </span>
          <input
            type="checkbox"
            checked={rules.avoidUltraProcessed}
            onChange={(e) => onChange({ ...rules, avoidUltraProcessed: e.target.checked })}
            className="peer sr-only"
          />
          <span aria-hidden className="relative h-6 w-11 shrink-0 rounded-full border border-line-strong bg-panel-2 transition peer-checked:border-signal peer-checked:bg-signal peer-focus-visible:ring-2 peer-focus-visible:ring-signal after:absolute after:left-0.5 after:top-0.5 after:size-[18px] after:rounded-full after:bg-ink after:transition peer-checked:after:translate-x-5 peer-checked:after:bg-carbon" />
        </label>

        <div>
          <span className="mb-2 block text-[14px] text-ink">{t("rp.never")}</span>
          <div className="flex flex-wrap gap-2">
            {rules.excludedIngredients.map((ing) => (
              <span key={ing} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-fail/40 bg-fail/10 pl-3 pr-1.5 text-[13px] text-ink">
                {ing}
                <button
                  aria-label={t("rp.remove", { x: ing })}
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
                placeholder={t("rp.neverPh")}
                className="h-full w-32 bg-transparent px-2 text-[13px] text-ink placeholder:text-ink-faint focus:outline-none"
              />
              <button type="submit" aria-label={t("rp.add")} className="px-2 text-ink-dim hover:text-signal-ink">
                <Plus className="size-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
