import { NextResponse } from "next/server";
import { adminFetch, configured, mailConfigured, sendMail } from "@/lib/server/verify";

/**
 * Monday 06:00 UTC (vercel.json): a short e-mail with last week's numbers and
 * an AI note, only for accounts that turned it on (user_state.settings.weeklyEmail).
 * Vercel calls cron routes with "Authorization: Bearer $CRON_SECRET".
 */
export const maxDuration = 300;

interface Item { status: string | null; scan: { nutrition?: Record<string, number | null>; triggeredRules?: { ruleId: string; severity: string }[] } }

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ code: "FORBIDDEN" }, { status: 403 });
  if (!configured() || !mailConfigured()) return NextResponse.json({ sent: 0, reason: "not configured" });

  const r = await adminFetch(`/rest/v1/user_state?select=user_id,settings&settings->>weeklyEmail=eq.true&limit=500`);
  const users = r.ok ? ((await r.json()) as { user_id: string; settings: { lang?: string; goal?: number } }[]) : [];
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const api = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
  let sent = 0;

  for (const u of users) {
    try {
      const ir = await adminFetch(`/rest/v1/program_items?select=status,scan->nutrition,scan->triggeredRules&added_by=eq.${u.user_id}&created_at=gte.${since}&limit=1000`);
      const rows = ir.ok ? ((await ir.json()) as { status: string | null; nutrition: Item["scan"]["nutrition"]; triggeredRules: Item["scan"]["triggeredRules"] }[]) : [];
      if (!rows.length) continue;
      const count = (s: string) => rows.filter((x) => x.status === s).length;
      const avg = (k: string) => {
        const v = rows.map((x) => x.nutrition?.[k]).filter((x): x is number => typeof x === "number");
        return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
      };
      const problems = new Map<string, number>();
      for (const x of rows) for (const t of x.triggeredRules ?? []) if (t.severity !== "PASS") problems.set(t.ruleId, (problems.get(t.ruleId) ?? 0) + 1);
      const stats = {
        scans: rows.length, pass: count("PASS"), warn: count("WARN"), fail: count("FAIL"),
        passPct: Math.round((count("PASS") / rows.length) * 100), goalPct: u.settings.goal ?? 70,
        averagesPer100g: { sugarG: avg("sugarG"), saltG: avg("saltG"), saturatedFatG: avg("saturatedFatG") },
        topProblems: [...problems.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4),
      };
      const sr = (u.settings.lang ?? "sr") === "sr";
      let note = "";
      if (api) {
        const nr = await fetch(`${api}/api/v1/insights/weekly`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stats, lang: sr ? "sr" : "en" }), signal: AbortSignal.timeout(40_000) }).catch(() => null);
        if (nr?.ok) note = ((await nr.json()) as { text: string }).text;
      }
      const ur = await adminFetch(`/auth/v1/admin/users/${u.user_id}`);
      const email = ur.ok ? ((await ur.json()) as { email?: string }).email : undefined;
      if (!email) continue;

      const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://labellens.vercel.app";
      const head = sr ? `Prošle nedelje: ${stats.passPct}% proizvoda po tvojim pravilima` : `Last week: ${stats.passPct}% of products fit your rules`;
      const line = sr
        ? `Skenirano ${stats.scans} · preporučeno ${stats.pass} · granično ${stats.warn} · ne preporučuje se ${stats.fail}. Cilj: ${stats.goalPct}%.`
        : `Scanned ${stats.scans} · fits ${stats.pass} · borderline ${stats.warn} · avoid ${stats.fail}. Goal: ${stats.goalPct}%.`;
      const off = sr ? "Isključi ove poruke u Nedeljnom pregledu." : "Turn these e-mails off in the Weekly overview.";
      const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
      await sendMail(email, head,
        `${head}\n\n${line}\n\n${note}\n\n${site}/week\n${off}`,
        `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;color:#111"><h2 style="margin:0 0 8px">${esc(head)}</h2><p style="color:#555">${esc(line)}</p>${note ? `<p style="line-height:1.55">${esc(note)}</p>` : ""}<p><a href="${site}/week" style="display:inline-block;background:#a0f110;color:#111;padding:10px 16px;border-radius:10px;text-decoration:none">${sr ? "Otvori pregled" : "Open the overview"}</a></p><p style="color:#999;font-size:12px">${esc(off)}</p></div>`);
      sent++;
    } catch (e) {
      console.error("[weekly]", u.user_id, (e as Error).message);
    }
  }
  return NextResponse.json({ sent, users: users.length });
}
