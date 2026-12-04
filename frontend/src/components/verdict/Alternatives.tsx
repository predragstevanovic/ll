"use client";

import { Loader2, RotateCcw, Sparkles } from "lucide-react";
import { useT } from "@/lib/i18n";
import type { Alternative, OffProduct } from "@/lib/off";
import { StatusDot } from "./StatusBadge";

/** "Swap it for…": same category, popular, and better against *your* rules. */
export function Alternatives({ data, onOpen }: { data: { loading: boolean; failed: boolean; items: Alternative[]; retry: () => void }; onOpen: (p: OffProduct) => void }) {
  const { t } = useT();
  return (
    <div data-reveal className="spot mt-5 p-6 md:p-8">
      <div className="mb-5 flex items-center gap-2 font-mono text-[11px] tracking-[0.12em] text-ink-faint">
        <Sparkles className="size-3.5 text-signal-ink" /> {t("alt.title")}
      </div>
      {data.loading ? (
        <p className="flex items-center gap-2 text-[14px] text-ink-dim"><Loader2 className="size-4 animate-spin" /> {t("alt.loading")}</p>
      ) : data.failed ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-[14px] text-ink-dim">{t("alt.failed")}</p>
          <button onClick={data.retry} className="btn-ghost h-9 px-4 text-[13px]"><RotateCcw className="size-3.5" /> {t("alt.retry")}</button>
        </div>
      ) : data.items.length === 0 ? (
        <p className="text-[14px] text-ink-dim">{t("alt.none")}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {data.items.map((a) => (
            <li key={a.product.code}>
              <button onClick={() => onOpen(a.product)} className="group flex h-full w-full flex-col rounded-2xl border border-line bg-canvas p-4 text-left transition duration-300 hover:-translate-y-1 hover:border-signal">
                <div className="flex h-24 items-center justify-center rounded-xl bg-white p-2">
                  {a.product.image_front_small_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.product.image_front_small_url} alt="" className="max-h-full max-w-full object-contain" loading="lazy" />
                  ) : <span className="font-mono text-[11px] text-black/40">{t("alt.noPhoto")}</span>}
                </div>
                <span className="mt-3 line-clamp-2 text-[14px] text-ink">{a.name}</span>
                <span className="mt-0.5 truncate text-[12px] text-ink-faint">{a.product.brands?.split(",")[0]}</span>
                <span className="mt-auto flex items-center justify-between pt-3">
                  <StatusDot status={a.status} />
                  {a.product.nutriscore_grade && "abcde".includes(a.product.nutriscore_grade) && (
                    <span className="font-mono text-[11px] uppercase text-ink-dim">Nutri {a.product.nutriscore_grade}</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
