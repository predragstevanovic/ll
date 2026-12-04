"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Camera, Check, Loader2, PenLine, TriangleAlert } from "lucide-react";
import { useT } from "@/lib/i18n";
import type { ManualEntry } from "@/lib/manual";
import { getCountry } from "@/lib/country";
import { readLabel } from "@/lib/ocr";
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

type Ocr =
  | { state: "idle" }
  | { state: "reading"; progress: number; preview: string }
  | { state: "done"; found: number; preview: string; text: string; basis: "100g" | "serving"; us: boolean }
  | { state: "failed"; preview: string; text?: string };

/**
 * Snap the label and the form fills itself (on-device OCR), or type it.
 * Auto-filled values stay editable and are highlighted so you check them
 * before the verdict: the same human-in-the-loop idea as the AI path.
 */
export function ManualEntryModal({ open, photo, onClose, onSubmit }: {
  open: boolean;
  photo?: File;
  onClose: () => void;
  onSubmit: (e: ManualEntry) => void;
}) {
  const { t, lang } = useT();
  const [name, setName] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [filled, setFilled] = useState<Set<string>>(new Set());
  /** Fields the photo didn't give: set to 0 and marked, so one tap checks the product. */
  const [zeroed, setZeroed] = useState<Set<string>>(new Set());
  const submitRef = useRef<HTMLButtonElement>(null);
  const [ingredients, setIngredients] = useState("");
  const [ocr, setOcr] = useState<Ocr>(() => (photo ? { state: "reading", progress: 0, preview: URL.createObjectURL(photo) } : { state: "idle" }));
  const fileRef = useRef<HTMLInputElement>(null);
  const started = useRef(false);

  const run = async (file: File, preview: string) => {
    try {
      const res = await readLabel(file, (p) => setOcr({ state: "reading", progress: p, preview }));
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(res.nutrition)) next[k] = String(v).replace(".", lang === "en" ? "." : ",");
      const missing = res.found > 0 ? FIELDS.map((f) => f.key as string).filter((k) => !(k in next)) : [];
      setValues((old) => ({ ...old, ...Object.fromEntries(missing.filter((k) => !old[k]?.trim()).map((k) => [k, "0"])), ...next }));
      setFilled(new Set(Object.keys(next)));
      setZeroed(new Set(missing));
      if (res.found > 0) {
        // jump straight to the check button once the fields are on screen
        window.setTimeout(() => {
          submitRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
          submitRef.current?.focus({ preventScroll: true });
        }, 250);
      }
      if (res.ingredients) setIngredients(res.ingredients);
      setOcr(res.found > 0 ? { state: "done", found: res.found, preview, text: res.text, basis: res.basis, us: res.usPanel } : { state: "failed", preview, text: res.text });
    } catch {
      setOcr({ state: "failed", preview });
    }
  };

  // A photo handed over by the scanner (no barcode found) is read straight away.
  useEffect(() => {
    if (!photo || started.current || ocr.state !== "reading") return;
    started.current = true;
    void run(photo, ocr.preview);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo]);

  const pick = (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    const preview = URL.createObjectURL(f);
    setOcr({ state: "reading", progress: 0, preview });
    void run(f, preview);
  };

  const parsed = Object.fromEntries(FIELDS.map((f) => [f.key, parse(values[f.key] ?? "")])) as Record<keyof NutritionFacts, number | null>;
  const invalid = Object.values(parsed).some((v) => Number.isNaN(v));
  const empty = FIELDS.filter((f) => f.key3).every((f) => parsed[f.key] == null);
  const reading = ocr.state === "reading";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (invalid || empty || reading) return;
    onSubmit({ name, nutrition: parsed as NutritionFacts, ingredientsText: ingredients });
    onClose();
  };

  return (
    <Sheet wide open={open} onClose={onClose} title={t("me.title")} eyebrow={<span className="flex items-center gap-2"><PenLine className="size-4" /> {t("me.eyebrow")}</span>}>
      <div className="mb-6 overflow-hidden rounded-2xl border border-line bg-canvas">
        <div className="flex items-center gap-4 p-4">
          {"preview" in ocr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={ocr.preview} alt="" className="size-16 shrink-0 rounded-xl border border-line object-cover" />
          ) : (
            <span className="flex size-16 shrink-0 items-center justify-center rounded-xl border border-dashed border-line-strong text-ink-faint"><Camera className="size-6" /></span>
          )}
          <div className="min-w-0 flex-1">
            {ocr.state === "idle" && <p className="text-[13px] leading-relaxed text-ink-dim">{t("me.snapHint")}</p>}
            {ocr.state === "reading" && (
              <>
                <p className="flex items-center gap-2 text-[14px] text-ink"><Loader2 className="size-4 animate-spin" /> {t("me.reading", { p: Math.round(ocr.progress * 100) })}</p>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-line">
                  <div className="h-full bg-signal transition-[width] duration-300" style={{ width: `${Math.max(4, ocr.progress * 100)}%` }} />
                </div>
                <p className="mt-1.5 text-[11px] text-ink-faint">{t("me.firstRun")} · {t("me.langs", { l: ["English", getCountry().name].join(" + ") })}</p>
              </>
            )}
            {ocr.state === "done" && (
              <>
                <p className="flex items-start gap-2 text-[14px] text-ink"><Check className="mt-0.5 size-4 shrink-0 text-pass" /> {t("me.filled", { n: ocr.found })}</p>
                {ocr.us && <p className={clsx("mt-1.5 text-[12px] leading-snug", ocr.basis === "serving" ? "text-warn" : "text-ink-dim")}>{t(ocr.basis === "serving" ? "me.perServing" : "me.usPanel")}</p>}
              </>
            )}
            {ocr.state === "failed" && (
              <p className="flex items-start gap-2 text-[13px] leading-relaxed text-ink"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" /> {t("me.none")}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          disabled={reading}
          onClick={() => fileRef.current?.click()}
          className="flex w-full items-center justify-center gap-2 border-t border-line bg-signal/90 py-3 text-[15px] font-medium text-carbon transition hover:bg-signal disabled:opacity-50"
        >
          <Camera className="size-4" /> {ocr.state === "idle" ? t("me.snap") : t("me.snapAgain")}
        </button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
      </div>

      <form onSubmit={submit} className="space-y-5">
        <Field label={t("me.name")}>
          <input value={name} onChange={(e) => setName(e.target.value.slice(0, 80))} placeholder={t("me.namePh")} className={INPUT} />
        </Field>
        <div>
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <span className="text-[14px] text-ink">{t("me.per100")}</span>
            <span className="text-right text-[12px] text-ink-faint">{filled.size ? t("me.checkFilled") : t("me.key3")}</span>
          </div>
          {zeroed.size > 0 && (
            <p className="mb-2 flex items-start gap-2 rounded-xl border border-warn/40 bg-warn/10 px-3 py-2 text-[12px] leading-relaxed text-ink">
              <span className="mt-1 size-2 shrink-0 rounded-full bg-warn" /> {t("me.zeroed")}
            </p>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {FIELDS.map((f) => (
              <label key={f.key} className="block">
                <span className={`mb-1 block truncate font-mono text-[11px] tracking-[0.06em] ${f.key3 ? "text-signal-ink" : "text-ink-faint"}`}>{t(`nut.${f.key}`).toUpperCase()}</span>
                <div className="relative">
                  <input
                    inputMode="decimal"
                    value={values[f.key] ?? ""}
                    onChange={(e) => {
                      setValues((v) => ({ ...v, [f.key]: e.target.value.slice(0, 8) }));
                      setFilled((s) => { const n = new Set(s); n.delete(f.key); return n; });
                      setZeroed((s) => { const n = new Set(s); n.delete(f.key); return n; });
                    }}
                    aria-invalid={Number.isNaN(parsed[f.key])}
                    className={clsx(INPUT, "pr-11 font-mono num aria-[invalid=true]:border-fail", filled.has(f.key) && "border-signal bg-signal/10", zeroed.has(f.key) && "border-warn/70 bg-warn/10 text-ink-dim")}
                    title={zeroed.has(f.key) ? t("me.zeroed") : undefined}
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
        {(ocr.state === "done" || ocr.state === "failed") && ocr.text ? (
          <details className="text-[12px] text-ink-faint">
            <summary className="cursor-pointer">{t("me.rawText")}</summary>
            <pre data-ocr-text className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-xl border border-line bg-canvas p-3 font-mono text-[11px]">{ocr.text}</pre>
          </details>
        ) : null}
        <button ref={submitRef} type="submit" disabled={invalid || empty || reading} className="btn-signal w-full scroll-mb-6 focus-visible:ring-4 focus-visible:ring-signal/40 focus:ring-4 focus:ring-signal/40 disabled:opacity-40">
          {t("me.submit")}
        </button>
        {empty && !reading && <p className="text-center text-[12px] text-ink-faint">{t("me.need")}</p>}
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
