import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import nodemailer from "nodemailer";

/**
 * Server-only helpers for e-mail verification: Supabase admin + PostgREST with
 * the service role (never sent to the browser) and SMTP through nodemailer.
 */
export const CODE_TTL_MS = 10 * 60_000;
export const MAX_ATTEMPTS = 5;
export const RESEND_COOLDOWN_MS = 45_000;

function cfg() {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url, key } : null;
}
export const configured = () => cfg() !== null;

/** SMTP settings; Gmail with an app password is the free default. */
export function mailConfigured() {
  return !!(process.env.SMTP_USER && process.env.SMTP_PASS);
}

async function sb(path: string, init: RequestInit = {}) {
  const c = cfg()!;
  return fetch(`${c.url}${path}`, {
    ...init,
    headers: { apikey: c.key, Authorization: `Bearer ${c.key}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    cache: "no-store",
  });
}

export interface AuthUser { id: string; email: string; email_confirmed_at: string | null }

export async function findUser(email: string): Promise<AuthUser | null> {
  const r = await sb(`/rest/v1/app_users?select=id&email=eq.${encodeURIComponent(email)}`);
  const rows = (await r.json().catch(() => [])) as { id: string }[];
  if (!rows[0]) return null;
  const u = await sb(`/auth/v1/admin/users/${rows[0].id}`);
  return u.ok ? ((await u.json()) as AuthUser) : null;
}

export async function createUser(email: string, password: string, name: string, confirmed = false) {
  return sb(`/auth/v1/admin/users`, {
    method: "POST",
    body: JSON.stringify({ email, password, email_confirm: confirmed, user_metadata: { name: name || email.split("@")[0] } }),
  });
}

export async function updateUser(id: string, patch: Record<string, unknown>) {
  return sb(`/auth/v1/admin/users/${id}`, { method: "PUT", body: JSON.stringify(patch) });
}

const pepper = () => cfg()!.key;
export const hashCode = (email: string, code: string) => createHash("sha256").update(`${pepper()}:${email}:${code}`).digest("hex");

export function sameHash(a: string, b: string) {
  const x = Buffer.from(a, "hex"), y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

export interface CodeRow { email: string; user_id: string; code_hash: string; expires_at: string; attempts: number; sent_at: string }

export async function getCode(email: string): Promise<CodeRow | null> {
  const r = await sb(`/rest/v1/signup_codes?select=*&email=eq.${encodeURIComponent(email)}`);
  const rows = (await r.json().catch(() => [])) as CodeRow[];
  return rows[0] ?? null;
}

export async function patchCode(email: string, patch: Partial<CodeRow>) {
  return sb(`/rest/v1/signup_codes?email=eq.${encodeURIComponent(email)}`, { method: "PATCH", body: JSON.stringify(patch) });
}

export async function deleteCode(email: string) {
  return sb(`/rest/v1/signup_codes?email=eq.${encodeURIComponent(email)}`, { method: "DELETE" });
}

/** New 6-digit code: stored hashed, sent in clear only by e-mail. */
export async function issueCode(user: { id: string; email: string }, lang: "sr" | "en") {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const row = {
    email: user.email,
    user_id: user.id,
    code_hash: hashCode(user.email, code),
    expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(),
    attempts: 0,
    sent_at: new Date().toISOString(),
  };
  const r = await sb(`/rest/v1/signup_codes?on_conflict=email`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(row),
  });
  if (!r.ok) throw new Error(`store code ${r.status}`);
  await sendCode(user.email, code, lang);
}

/** Any e-mail from LabelLens (weekly summary, alerts). Throws MAIL_UNAVAILABLE without SMTP. */
export async function sendMail(to: string, subject: string, text: string, html: string) {
  if (!mailConfigured()) throw new Error("MAIL_UNAVAILABLE");
  const port = Number(process.env.SMTP_PORT ?? 465);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? "smtp.gmail.com", port, secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  await transport.sendMail({ from: process.env.MAIL_FROM ?? `LabelLens <${process.env.SMTP_USER}>`, to, subject, text, html });
}

/** PostgREST / admin API with the service role, for server routes. */
export const adminFetch = (path: string, init: RequestInit = {}) => sb(path, init);

async function sendCode(to: string, code: string, lang: "sr" | "en") {
  if (!mailConfigured()) {
    // Local development without SMTP: the code goes to the server log only.
    if (process.env.NODE_ENV !== "production") { console.log(`[verify] code for ${to}: ${code}`); return; }
    throw new Error("MAIL_UNAVAILABLE");
  }
  const port = Number(process.env.SMTP_PORT ?? 465);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? "smtp.gmail.com",
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  const sr = lang === "sr";
  const subject = sr ? `${code} je tvoj LabelLens kod` : `${code} is your LabelLens code`;
  const lead = sr ? "Unesi ovaj kod da potvrdiš e-poštu i završiš registraciju:" : "Enter this code to confirm your e-mail and finish signing up:";
  const foot = sr ? "Kod važi 10 minuta. Ako nisi ti pravio nalog, samo ignoriši ovu poruku." : "The code is valid for 10 minutes. If you didn't sign up, just ignore this e-mail.";
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  await transport.sendMail({
    from: process.env.MAIL_FROM ?? `LabelLens <${process.env.SMTP_USER}>`,
    to,
    subject,
    text: `${lead}\n\n${spaced}\n\n${foot}`,
    html: `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:440px;margin:0 auto;padding:32px 24px;color:#0f1113">
  <div style="font-weight:700;font-size:18px;letter-spacing:-0.02em">LabelLens<span style="color:#9be010">.</span></div>
  <p style="margin:28px 0 12px;font-size:15px;line-height:1.5">${lead}</p>
  <div style="font-size:34px;font-weight:700;letter-spacing:0.18em;background:#f2f4ee;border:1px solid #e2e6da;border-radius:14px;padding:18px 0;text-align:center">${spaced}</div>
  <p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:#5b6166">${foot}</p>
</div>`,
  });
}

const WINDOW_MS = 10 * 60_000;
const hits = new Map<string, number[]>();
/** Per-IP rate limit (in memory, per server instance). */
export function limited(req: Request, bucket: string, max: number) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const k = `${bucket}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(k) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(k, recent);
  return recent.length > max;
}

export const langOf = (req: Request, body: { lang?: unknown }): "sr" | "en" =>
  body.lang === "en" ? "en" : body.lang === "sr" ? "sr" : /^sr|^hr|^bs/i.test(req.headers.get("accept-language") ?? "") ? "sr" : "en";
