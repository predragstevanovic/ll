"use client";

import { useState } from "react";
import { Check, Loader2, ShieldAlert } from "lucide-react";
import { addRecall } from "@/lib/alerts";
import { useT } from "@/lib/i18n";

const INPUT = "h-10 w-full rounded-xl border border-line bg-canvas px-3 text-[14px] text-ink placeholder:text-ink-faint focus:border-signal focus:outline-none";
const EMPTY = { title: "", product_name: "", brand: "", barcodes: "", reason: "", url: "" };

/** Analysts enter a recall (from a national notice or a RASFF entry); people who have the product get an alert. */
export function RecallForm() {
  const { t } = useT();
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const barcodes = f.barcodes.split(/[\s,;]+/).map((x) => x.replace(/\D/g, "")).filter((x) => x.length >= 8);
  const ok = f.title.trim().length >= 3 && (barcodes.length > 0 || (f.brand.trim() && f.product_name.trim()));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      await addRecall({ ...f, barcodes });
      setF(EMPTY);
      setMsg({ ok: true, text: t("rf.saved") });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
    setBusy(false);
  };

  return (
    <section className="spot p-6">
      <h2 className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-ink-faint"><ShieldAlert className="size-4" /> {t("rf.title").toUpperCase()}</h2>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-dim">{t("rf.body")}</p>
      <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
        <input value={f.title} onChange={set("title")} placeholder={t("rf.titlePh")} className={`${INPUT} sm:col-span-2`} />
        <input value={f.brand} onChange={set("brand")} placeholder={t("rf.brand")} className={INPUT} />
        <input value={f.product_name} onChange={set("product_name")} placeholder={t("rf.product")} className={INPUT} />
        <input value={f.barcodes} onChange={set("barcodes")} placeholder={t("rf.barcodes")} inputMode="numeric" className={`${INPUT} sm:col-span-2`} />
        <textarea value={f.reason} onChange={set("reason")} placeholder={t("rf.reason")} rows={2} className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-[14px] text-ink placeholder:text-ink-faint focus:border-signal focus:outline-none sm:col-span-2" />
        <input value={f.url} onChange={set("url")} placeholder={t("rf.url")} inputMode="url" className={`${INPUT} sm:col-span-2`} />
        <div className="flex items-center gap-3 sm:col-span-2">
          <button type="submit" disabled={!ok || busy} className="btn-signal !h-10 !rounded-xl px-4 text-[14px] disabled:opacity-40">{busy ? <Loader2 className="size-4 animate-spin" /> : <ShieldAlert className="size-4" />} {t("rf.save")}</button>
          {msg && <span className={msg.ok ? "flex items-center gap-1 text-[13px] text-pass" : "text-[13px] text-fail"}>{msg.ok && <Check className="size-4" />} {msg.text}</span>}
        </div>
        <p className="text-[11px] text-ink-faint sm:col-span-2">{t("rf.hint")}</p>
      </form>
    </section>
  );
}
