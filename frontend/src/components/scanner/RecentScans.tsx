"use client";

import { History } from "lucide-react";
import { useT } from "@/lib/i18n";
import type { ScanView } from "@/lib/types";
import { StatusDot } from "@/components/verdict/StatusBadge";

export function RecentScans({ scans, onOpen }: { scans: ScanView[]; onOpen: (s: ScanView) => void }) {
  const { t, lang } = useT();
  return (
    <div className="spot overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <span className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-ink-dim">
          <History className="size-3.5" /> {t("rs.title")}
        </span>
        <span className="font-mono text-[11px] text-ink-faint num">{scans.length}/50</span>
      </div>
      {scans.length === 0 ? (
        <p className="px-5 py-6 text-[14px] text-ink-faint">
          {t("rs.empty")}
        </p>
      ) : (
        <ul className="max-h-64 divide-y divide-line overflow-y-auto">
          {scans.map((s) => (
            <li key={s.scanId}>
              <button onClick={() => onOpen(s)} className="flex w-full items-center gap-3 px-5 py-3 text-left transition duration-300 hover:bg-ink/[0.03] hover:pl-6">
                {s.thumbnail ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.thumbnail} alt="" className="size-9 shrink-0 rounded-lg border border-line object-cover" />
                ) : (
                  <span className="size-9 shrink-0 rounded-lg border border-line bg-panel-2" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] text-ink">{s.productName || t("rs.unnamed")}</span>
                  <span className="block font-mono text-[11px] text-ink-faint num">
                    {new Date(s.savedAt).toLocaleString(lang === "sr" ? "sr-Latn-RS" : undefined, { dateStyle: "short", timeStyle: "short" })}
                  </span>
                </span>
                {s.status && <StatusDot status={s.status} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
