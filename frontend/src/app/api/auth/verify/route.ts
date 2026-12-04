import { NextResponse } from "next/server";
import {
  MAX_ATTEMPTS, configured, deleteCode, getCode, hashCode, limited, patchCode, sameHash, updateUser,
} from "@/lib/server/verify";

/** Step 2 of sign-up: the 6-digit code confirms the e-mail. */
const fail = (status: number, code: string, message: string, extra: object = {}) => NextResponse.json({ code, message, ...extra }, { status });

export async function POST(req: Request) {
  if (!configured()) return fail(503, "AUTH_UNAVAILABLE", "Not configured");
  if (limited(req, "verify", 30)) return fail(429, "TOO_MANY", "Too many attempts");

  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const code = String(body?.code ?? "").replace(/\D/g, "");
  if (code.length !== 6) return fail(400, "CODE_INVALID", "Enter the 6-digit code");

  const row = await getCode(email);
  if (!row) return fail(400, "CODE_EXPIRED", "No pending code");
  if (Date.parse(row.expires_at) < Date.now()) return fail(400, "CODE_EXPIRED", "Code expired");
  if (row.attempts >= MAX_ATTEMPTS) return fail(429, "CODE_LOCKED", "Too many wrong codes");

  if (!sameHash(row.code_hash, hashCode(email, code))) {
    await patchCode(email, { attempts: row.attempts + 1 });
    const left = MAX_ATTEMPTS - row.attempts - 1;
    return left > 0 ? fail(400, "CODE_INVALID", "Wrong code", { left }) : fail(429, "CODE_LOCKED", "Too many wrong codes");
  }

  const r = await updateUser(row.user_id, { email_confirm: true });
  if (!r.ok) return fail(502, "AUTH_FAILED", "Could not confirm");
  await deleteCode(email);
  return NextResponse.json({ ok: true });
}
