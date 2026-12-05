import { NextResponse } from "next/server";
import { pushPending } from "@/lib/server/push";
import { configured } from "@/lib/server/verify";

/**
 * Daily (vercel.json): pushes alerts not pushed yet (recalls entered by
 * analysts, label changes). No external sources are called.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ code: "FORBIDDEN" }, { status: 403 });
  if (!configured()) return NextResponse.json({ sent: 0 });
  return NextResponse.json(await pushPending().catch(() => ({ sent: 0, alerts: 0 })));
}
