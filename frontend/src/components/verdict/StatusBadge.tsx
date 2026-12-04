import clsx from "clsx";
import type { Status } from "@/lib/types";

export const STATUS_STYLE: Record<Status, { text: string; bg: string; border: string; label: string }> = {
  PASS: { text: "text-pass", bg: "bg-pass", border: "border-pass/40", label: "Within your rules" },
  WARN: { text: "text-warn", bg: "bg-warn", border: "border-warn/40", label: "Close to your limits" },
  FAIL: { text: "text-fail", bg: "bg-fail", border: "border-fail/40", label: "Breaks your rules" },
};

export function StatusDot({ status }: { status: Status }) {
  return (
    <span className={clsx("inline-flex items-center gap-1.5 font-mono text-[11px] tracking-[0.1em]", STATUS_STYLE[status].text)}>
      <span className={clsx("size-1.5 rounded-full", STATUS_STYLE[status].bg)} />
      {status}
    </span>
  );
}
