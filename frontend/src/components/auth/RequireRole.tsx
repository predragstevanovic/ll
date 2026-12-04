"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { atLeast, type Role } from "@/lib/supabase";

/**
 * Client gate for a page. Not the security boundary: the database enforces
 * every permission with row-level security; this only picks what to show.
 */
export function RequireRole({ role, children }: { role: Role; children: React.ReactNode }) {
  const { ready, session, account } = useAuth();
  const router = useRouter();
  const { t } = useT();

  useEffect(() => {
    if (ready && !session) router.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
  }, [ready, session, router]);

  if (!ready || !session) return <div className="flex min-h-[70vh] items-center justify-center"><Loader2 className="size-6 animate-spin text-ink-faint" /></div>;
  if (!atLeast(account?.role, role)) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-5 text-center">
        <Lock className="size-9 text-ink-faint" />
        <h1 className="mt-5 font-display text-3xl font-bold tracking-[-0.03em] text-ink">{t("auth.denied")}</h1>
        <p className="mt-3 text-[15px] text-ink-dim">{t("auth.deniedBody", { r: t(`role.${role}`) })}</p>
        <Link href="/" className="btn-ghost mt-7">{t("auth.back")}</Link>
      </div>
    );
  }
  return <>{children}</>;
}
