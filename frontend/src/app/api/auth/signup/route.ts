import { NextResponse } from "next/server";
import {
  RESEND_COOLDOWN_MS, configured, createUser, findUser, getCode, issueCode, langOf, limited, mailConfigured, updateUser,
} from "@/lib/server/verify";

/**
 * Step 1 of sign-up: the account is created unconfirmed and a 6-digit code is
 * e-mailed. Signing in is impossible until /api/auth/verify confirms it.
 * Until SMTP is configured, the account is created confirmed (no code).
 * New accounts always get the role "user"; only an admin can raise it.
 */
const fail = (status: number, code: string, message: string) => NextResponse.json({ code, message }, { status });

export async function POST(req: Request) {
  if (!configured()) return fail(503, "AUTH_UNAVAILABLE", "Sign-up is not configured");
  if (limited(req, "signup", 6)) return fail(429, "TOO_MANY", "Too many sign-ups, try again later");

  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  const name = String(body?.name ?? "").trim().slice(0, 60);
  if (body?.website) return fail(400, "AUTH_FAILED", "Rejected"); // honeypot
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) return fail(400, "INVALID_EMAIL", "Invalid e-mail");
  if (password.length < 8 || password.length > 72) return fail(400, "WEAK_PASSWORD", "Password must be 8–72 characters");
  const lang = langOf(req, body ?? {});

  let user = await findUser(email);
  if (user?.email_confirmed_at) return fail(409, "EMAIL_TAKEN", "This e-mail already has an account");
  const needCode = mailConfigured();

  if (!needCode) {
    const meta = { name: name || email.split("@")[0] };
    const res = user
      ? await updateUser(user.id, { password, email_confirm: true, user_metadata: meta })
      : await createUser(email, password, name, true);
    if (res.ok) return NextResponse.json({ ok: true, pending: false }, { status: 201 });
    const err = await res.json().catch(() => ({}));
    const msg = String(err?.msg ?? err?.message ?? "");
    if (/already|registered|exists/i.test(msg)) return fail(409, "EMAIL_TAKEN", "This e-mail already has an account");
    if (/password/i.test(msg)) return fail(400, "WEAK_PASSWORD", msg);
    return fail(502, "AUTH_FAILED", "Could not create the account");
  }

  if (user) {
    // Unfinished sign-up: take the new password, send a fresh code (not too often).
    const prev = await getCode(email);
    if (prev && Date.now() - Date.parse(prev.sent_at) < RESEND_COOLDOWN_MS) return NextResponse.json({ ok: true, pending: true });
    await updateUser(user.id, { password, user_metadata: { name: name || email.split("@")[0] } });
  } else {
    const res = await createUser(email, password, name);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg = String(err?.msg ?? err?.message ?? "");
      if (/already|registered|exists/i.test(msg)) return fail(409, "EMAIL_TAKEN", "This e-mail already has an account");
      if (/password/i.test(msg)) return fail(400, "WEAK_PASSWORD", msg);
      return fail(502, "AUTH_FAILED", "Could not create the account");
    }
    const created = (await res.json()) as { id: string; email: string };
    user = { id: created.id, email, email_confirmed_at: null };
  }

  try {
    await issueCode({ id: user.id, email }, lang);
  } catch {
    return fail(502, "MAIL_FAILED", "Could not send the code");
  }
  return NextResponse.json({ ok: true, pending: true }, { status: 201 });
}
