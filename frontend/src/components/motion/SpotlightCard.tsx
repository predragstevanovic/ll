"use client";

import { useRef } from "react";
import clsx from "clsx";

/** Card with a cursor-tracking radial spotlight and 1px border illumination. */
export function SpotlightCard({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      onPointerMove={(e) => {
        const r = ref.current!.getBoundingClientRect();
        ref.current!.style.setProperty("--x", `${e.clientX - r.left}px`);
        ref.current!.style.setProperty("--y", `${e.clientY - r.top}px`);
      }}
      className={clsx(
        "ticks group relative border border-line bg-panel transition-colors duration-300 hover:border-line-strong",
        "before:pointer-events-none",
        className,
      )}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: "radial-gradient(420px circle at var(--x) var(--y), rgb(160 241 16 / 0.07), transparent 45%)" }}
      />
      <div className="relative">{children}</div>
    </div>
  );
}
