import { NextResponse } from "next/server";

/**
 * Account creation. The project is managed through the Vercel integration,
 * where e-mail confirmation can't be switched off, so the server creates the
 * user already confirmed (service role, never sent to the browser). New
 * accounts always get the role "user"; only an admin can raise it.
 */
const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 5;
const hits = new Map<string, number[]>();

function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > MAX_PER_WINDOW;
}

const fail = (status: number, code: string, message: string) => NextResponse.json({ code, message }, { status });

export async function POST(req: Request) {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return fail(503, "AUTH_UNAVAILABLE", "Sign-up is not configured");

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (limited(ip)) return fail(429, "TOO_MANY", "Too many sign-ups, try again later");

  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  const name = String(body?.name ?? "").trim().slice(0, 60);
  if (body?.website) return fail(400, "AUTH_FAILED", "Rejected"); // honeypot
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) return fail(400, "INVALID_EMAIL", "Invalid e-mail");
  if (password.length < 8 || password.length > 72) return fail(400, "WEAK_PASSWORD", "Password must be 8–72 characters");

  const res = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { name: name || email.split("@")[0] } }),
  });
  if (res.ok) return NextResponse.json({ ok: true }, { status: 201 });
  const err = await res.json().catch(() => ({}));
  const msg = String(err?.msg ?? err?.message ?? "");
  if (res.status === 422 && /already|registered|exists/i.test(msg)) return fail(409, "EMAIL_TAKEN", "This e-mail already has an account");
  if (/password/i.test(msg)) return fail(400, "WEAK_PASSWORD", msg);
  return fail(502, "AUTH_FAILED", "Could not create the account");
}
