"use client";

import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import clsx from "clsx";
import { useT } from "@/lib/i18n";

const subscribe = () => () => {};

/**
 * Light / dark switch with a sliding knob. Where the View Transitions API exists
 * the new theme spreads as a circle from the switch; elsewhere colors crossfade.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const { t } = useT();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const dark = mounted && resolvedTheme === "dark";

  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const next = dark ? "light" : "dark";
    const root = document.documentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!document.startViewTransition || reduced) {
      root.classList.add("theme-fade");
      setTheme(next);
      window.setTimeout(() => root.classList.remove("theme-fade"), 600);
      return;
    }

    const r = e.currentTarget.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

    const transition = document.startViewTransition(() => {
      flushSync(() => setTheme(next));
    });
    transition.ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 750, easing: "cubic-bezier(0.16, 1, 0.3, 1)", pseudoElement: "::view-transition-new(root)" },
      );
    });
  };

  return (
    <button
      type="button"
      onClick={toggle}
      role="switch"
      aria-checked={dark}
      aria-label={dark ? t("theme.light") : t("theme.dark")}
      className={clsx(
        "relative flex h-9 w-16 shrink-0 items-center rounded-full border border-line bg-ink/[0.04] p-1 transition-colors hover:border-line-strong",
        className,
      )}
    >
      <span
        className={clsx(
          "absolute top-1 flex size-7 items-center justify-center rounded-full bg-signal text-carbon shadow-[0_4px_14px_-4px_rgba(110,170,0,0.65)] transition-transform duration-500 ease-[cubic-bezier(.16,1,.3,1)]",
          dark ? "translate-x-7" : "translate-x-0",
        )}
      >
        {dark ? <Moon className="size-3.5" strokeWidth={1.9} /> : <Sun className="size-3.5" strokeWidth={1.9} />}
      </span>
      <Sun className="ml-1.5 size-3 text-ink/35" aria-hidden />
      <Moon className="ml-auto mr-1.5 size-3 text-ink/35" aria-hidden />
    </button>
  );
}
