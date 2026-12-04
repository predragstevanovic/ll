"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n";
import { PenLine } from "lucide-react";
import type { ManualEntry } from "@/lib/manual";
import type { NutritionFacts } from "@/lib/types";
import { Sheet } from "./Sheet";

const FIELDS: { key: keyof NutritionFacts; unit: string; key3?: boolean }[] = [
  { key: "sugarG", unit: "g", key3: true },
  { key: "saltG", unit: "g", key3: true },
  { key: "saturatedFatG", unit: "g", key3: true },
  { key: "energyKcal", unit: "kcal" },
  { key: "fatG", unit: "g" },
  { key: "carbohydrateG", unit: "g" },
  { key: "fiberG", unit: "g" },
  { key: "proteinG", unit: "g" },
];

const parse = (v: string) => {
  const t = v.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

/** Typing values from the pack: works offline, costs nothing, still a deterministic verdict. */
export function ManualEntryModal({ open, onClose, onSubmit }: { open: boolean; onClose: () => void; onSubmit: (e: ManualEntry) => void }) {
  const [name, setName] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [ingredients, setIngredients] = useState("");
  const { t } = useT();

  const parsed = Object.fromEntries(FIELDS.map((f) => [f.key, parse(values[f.key] ?? "")])) as Record<keyof NutritionFacts, number | null>;
  const invalid = Object.values(parsed).some((v) => Number.isNaN(v));
  const empty = FIELDS.filter((f) => f.key3).every((f) => parsed[f.key] == null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (invalid || empty) return;
    onSubmit({ name, nutrition: parsed as NutritionFacts, ingredientsText: ingredients });
    onClose();
  };

  return (
    <Sheet wide open={open} onClose={onClose} title={t("me.title")} eyebrow={<span className="flex items-center gap-2"><PenLine className="size-4" /> {t("me.eyebrow")}</span>}>
      <form onSubmit={submit} className="space-y-5">
        <Field label={t("me.name")}>
          <input value={name} onChange={(e) => setName(e.target.value.slice(0, 80))} placeholder={t("me.namePh")} className={INPUT} />
        </Field>
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-[14px] text-ink">{t("me.per100")}</span>
            <span className="text-[12px] text-ink-faint">{t("me.key3")}</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {FIELDS.map((f) => (
              <label key={f.key} className="block">
                <span className={`mb-1 block font-mono text-[11px] tracking-[0.06em] ${f.key3 ? "text-signal-ink" : "text-ink-faint"}`}>{t(`nut.${f.key}`).toUpperCase()}</span>
                <div className="relative">
                  <input
                    inputMode="decimal"
                    value={values[f.key] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value.slice(0, 8) }))}
                    aria-invalid={Number.isNaN(parsed[f.key])}
                    className={`${INPUT} pr-11 font-mono num aria-[invalid=true]:border-fail`}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-ink-faint">{f.unit}</span>
                </div>
              </label>
            ))}
          </div>
        </div>
        <Field label={t("me.ingredients")}>
          <textarea value={ingredients} onChange={(e) => setIngredients(e.target.value.slice(0, 2000))} rows={3} placeholder={t("me.ingredientsPh")} className={`${INPUT} h-auto py-3`} />
        </Field>
        <button type="submit" disabled={invalid || empty} className="btn-signal w-full disabled:opacity-40">
          {t("me.submit")}
        </button>
        {empty && <p className="text-center text-[12px] text-ink-faint">{t("me.need")}</p>}
      </form>
    </Sheet>
  );
}

const INPUT = "h-11 w-full rounded-xl border border-line bg-canvas px-3 text-[15px] text-ink placeholder:text-ink-faint focus:border-signal focus:outline-none";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[14px] text-ink">{label}</span>
      {children}
    </label>
  );
}
