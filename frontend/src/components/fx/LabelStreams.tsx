"use client";

import { useEffect, useRef } from "react";

type Packet = { x: number; speed: number; len: number; hot: boolean; verdict: 0 | 1 | 2 };
type Stream = { offset: number; outOffset: number; phase: number; amp: number; freq: number; packets: Packet[] };

/**
 * The hero's living diagram of the product: raw label data streams in from the
 * left, converges through the lens (the LabelLens mark), and leaves as verdicts:
 * packets turn lime / white (brand colours) after the focal point. The cursor
 * bends the field like a lens.
 *
 * Perf: one 2D canvas, DPR capped at 1.5, paused off-screen and in hidden tabs,
 * single static frame for reduced motion. Re-reads colors on theme change.
 */
/** Where the streams converge, as fractions of the canvas: desktop (≥768 px) and phone. */
export interface StreamFocus { x: number; y: number; mx: number; my: number }
const HERO_FOCUS: StreamFocus = { x: 0.72, y: 0.46, mx: 0.5, my: 0.19 };

export function LabelStreams({ className, focus: at = HERO_FOCUS }: { className?: string; focus?: StreamFocus }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, t = 0, raf = 0, running = false, visible = true;
    let last = performance.now();
    let streams: Stream[] = [];
    const mouse = { x: -9999, y: -9999, tx: -9999, ty: -9999 };
    let fg = "15,17,19";
    let acc = "104,160,0";
    let verdictRgb: [string, string, string] = ["5,150,105", "180,83,9", "220,38,38"];
    let dark = false;
    let lineIn: CanvasGradient | null = null;

    const rgb = (hex: string) => {
      const m = hex.trim().replace("#", "");
      return [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16)).join(",");
    };
    const readColors = () => {
      const cs = getComputedStyle(document.documentElement);
      fg = cs.getPropertyValue("--fg-rgb").replace(/\s+/g, "") || fg;
      acc = cs.getPropertyValue("--stream-accent").replace(/\s+/g, "") || acc;
      dark = document.documentElement.classList.contains("dark");
      // Brand palette after the lens: lime + white (dark) / lime + ink (light, where white would vanish).
      const lime = rgb(cs.getPropertyValue("--signal")) || "160,241,16";
      const limeInk = rgb(cs.getPropertyValue("--signal-ink")) || lime;
      verdictRgb = dark ? [lime, "255,255,255", lime] : [limeInk, "15,17,19", lime];
    };

    const focus = () => ({ x: w < 768 ? w * at.mx : w * at.x, y: w < 768 ? h * at.my : h * at.y });

    const pickVerdict = (): 0 | 1 | 2 => {
      const r = Math.random();
      return r < 0.62 ? 0 : r < 0.85 ? 1 : 2;
    };

    const build = () => {
      const rect = canvas.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = w < 768 ? 18 : 32;
      streams = Array.from({ length: count }, (_, i) => {
        const n = i / (count - 1);
        return {
          offset: (n - 0.5) * h * 1.1,
          // after the lens the field re-opens into a tighter, ordered fan
          outOffset: (n - 0.5) * h * 0.55,
          phase: Math.random() * Math.PI * 2,
          amp: 4 + Math.random() * 10,
          freq: 0.002 + Math.random() * 0.003,
          packets: Array.from({ length: 1 + (Math.random() < 0.5 ? 1 : 0) }, () => ({
            x: Math.random() * w,
            speed: 70 + Math.random() * 150,
            len: 30 + Math.random() * 70,
            hot: Math.random() < 0.2,
            verdict: pickVerdict(),
          })),
        };
      });

      lineIn = ctx.createLinearGradient(0, 0, w, 0);
      lineIn.addColorStop(0, `rgba(${fg},0)`);
      lineIn.addColorStop(0.35, `rgba(${fg},${dark ? 0.1 : 0.12})`);
      lineIn.addColorStop(0.72, `rgba(${fg},${dark ? 0.18 : 0.2})`);
      lineIn.addColorStop(1, `rgba(${fg},0)`);
    };

    const yAt = (s: Stream, x: number, f: { x: number; y: number }) => {
      const spread = w * 0.18;
      const dx = (x - f.x) / spread;
      const pinch = Math.exp(-dx * dx);
      const base = x < f.x ? s.offset : s.outOffset;
      let y = f.y + base * (1 - 0.95 * pinch);
      y += s.amp * (1 - pinch) * Math.sin(x * s.freq + t * 0.6 + s.phase);
      const mdx = x - mouse.x;
      const mdy = y - mouse.y;
      const d2 = mdx * mdx + mdy * mdy;
      if (d2 < 44000) {
        const k = 1 - d2 / 44000;
        y += (mdy > 0 ? 1 : -1) * k * k * 28;
      }
      return y;
    };

    const draw = (dt: number) => {
      ctx.clearRect(0, 0, w, h);
      const f = focus();
      const step = w < 768 ? 14 : 10;

      ctx.lineWidth = 1;
      ctx.strokeStyle = lineIn!;
      ctx.beginPath();
      for (const s of streams) {
        for (let x = 0; x <= w + step; x += step) {
          const y = yAt(s, x, f);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      }
      ctx.stroke();

      ctx.lineCap = "round";
      for (const s of streams) {
        for (const p of s.packets) {
          p.x += p.speed * dt;
          if (p.x - p.len > w) {
            p.x = -Math.random() * w * 0.3;
            p.hot = Math.random() < 0.2;
            p.verdict = pickVerdict();
          }
          const x0 = Math.max(0, p.x - p.len);
          const x1 = Math.min(w, p.x);
          if (x1 <= x0) continue;
          const judged = p.x > f.x + 10;
          const c = judged ? verdictRgb[p.verdict] : p.hot ? acc : fg;
          const a = judged ? 0.95 : p.hot ? 1 : 0.45;
          const g = ctx.createLinearGradient(x0, 0, x1, 0);
          g.addColorStop(0, `rgba(${c},0)`);
          g.addColorStop(1, `rgba(${c},${a})`);
          ctx.strokeStyle = g;
          ctx.lineWidth = judged || p.hot ? 1.6 : 1.2;
          ctx.beginPath();
          for (let x = x0; x <= x1; x += 4) {
            const y = yAt(s, x, f);
            if (x === x0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
          if ((judged || p.hot) && p.x < w) {
            ctx.fillStyle = `rgba(${c},1)`;
            ctx.beginPath();
            ctx.arc(p.x, yAt(s, p.x, f), 1.7, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // lens glow + scanning ring
      const rg = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 150);
      rg.addColorStop(0, `rgba(${acc},${dark ? 0.28 : 0.4})`);
      rg.addColorStop(1, `rgba(${acc},0)`);
      ctx.fillStyle = rg;
      ctx.fillRect(f.x - 150, f.y - 150, 300, 300);
      const ring = (t * 0.55) % 1;
      ctx.strokeStyle = `rgba(${acc},${0.5 * (1 - ring)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 60 + ring * 90, 0, Math.PI * 2);
      ctx.stroke();
    };

    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      t += dt;
      mouse.x += (mouse.tx - mouse.x) * 0.08;
      mouse.y += (mouse.ty - mouse.y) * 0.08;
      draw(dt);
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (running || reduced) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    const sync = () => (visible && !document.hidden ? start() : stop());

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      mouse.tx = e.clientX - r.left;
      mouse.ty = e.clientY - r.top;
      if (mouse.x < -1000) {
        mouse.x = mouse.tx;
        mouse.y = mouse.ty;
      }
    };
    const onLeave = () => {
      mouse.tx = -9999;
      mouse.ty = -9999;
    };

    readColors();
    build();
    draw(0);
    const mo = new MutationObserver(() => { readColors(); build(); draw(0); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const ro = new ResizeObserver(() => { build(); draw(0); });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); });
    io.observe(canvas);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    sync();

    return () => {
      stop();
      mo.disconnect();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, [at.x, at.y, at.mx, at.my]);

  return <canvas ref={ref} className={className} aria-hidden />;
}
