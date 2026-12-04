import { NextResponse } from "next/server";
import { RESEND_COOLDOWN_MS, configured, findUser, getCode, issueCode, langOf, limited } from "@/lib/server/verify";

/** A fresh code for an unfinished sign-up. Says nothing about whether the e-mail exists. */
export async function POST(req: Request) {
  if (!configured()) return NextResponse.json({ code: "AUTH_UNAVAILABLE" }, { status: 503 });
  if (limited(req, "resend", 6)) return NextResponse.json({ code: "TOO_MANY" }, { status: 429 });
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const user = email ? await findUser(email) : null;
  if (user && !user.email_confirmed_at) {
    const prev = await getCode(email);
    const wait = prev ? RESEND_COOLDOWN_MS - (Date.now() - Date.parse(prev.sent_at)) : 0;
    if (wait > 0) return NextResponse.json({ code: "COOLDOWN", wait: Math.ceil(wait / 1000) }, { status: 429 });
    try { await issueCode({ id: user.id, email }, langOf(req, body ?? {})); } catch { return NextResponse.json({ code: "MAIL_FAILED" }, { status: 502 }); }
  }
  return NextResponse.json({ ok: true });
}
