import { NextResponse } from "next/server";
import { pushPending } from "@/lib/server/push";
import { adminFetch, configured } from "@/lib/server/verify";

/**
 * Daily (vercel.json): EU RASFF Window alert notifications for food from the
 * last days become recalls (a public feed in the app). RASFF publishes no
 * barcodes, so analysts add barcodes or brand + name for products sold here;
 * that is what triggers personal alerts (database function match_recall).
 * Then pending alerts are pushed.
 *
 * The RASFF Window has no documented API; this uses the public search the
 * RASFF Window site itself calls. If it changes, the import just finds nothing.
 */
export const maxDuration = 120;

interface Notif {
  notifId: number; reference: string; ecValidationDate: string; subject: string;
  productType?: { description: string }; notificationClassification?: { description: string };
  riskDecision?: { description: string }; originCountries?: { organizationName: string }[];
}

const RASFF = "https://webgate.ec.europa.eu/rasff-window/backend/public/notification/search/consolidated/en/";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ code: "FORBIDDEN" }, { status: 403 });
  if (!configured()) return NextResponse.json({ imported: 0 });

  const since = Date.now() - 3 * 86_400_000;
  const found: Notif[] = [];
  for (let page = 1; page <= 4; page++) {
    const r = await fetch(RASFF, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ parameters: { pageNumber: page, itemsPerPage: 50 } }), signal: AbortSignal.timeout(20_000),
    }).catch(() => null);
    if (!r?.ok) break;
    const list = ((await r.json()) as { notifications?: Notif[] }).notifications ?? [];
    const parsed = list.map((n) => ({ n, t: parseDate(n.ecValidationDate) }));
    found.push(...parsed.filter(({ n, t }) => t >= since && n.productType?.description === "food"
      && n.notificationClassification?.description === "alert notification").map(({ n }) => n));
    if (!parsed.length || parsed.at(-1)!.t < since) break;
  }

  const rows = found.map((n) => ({
    source: "rasff", external_ref: `rasff:${n.reference}`, title: n.subject.trim().slice(0, 300),
    risk: n.riskDecision?.description ?? null, country: n.originCountries?.map((c) => c.organizationName).join(", ") || null,
    url: `https://webgate.ec.europa.eu/rasff-window/screen/notification/${n.notifId}`,
    published_at: new Date(parseDate(n.ecValidationDate)).toISOString(),
  }));
  if (rows.length) await adminFetch(`/rest/v1/recalls?on_conflict=external_ref`, { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(rows) });
  const push = await pushPending().catch(() => ({ sent: 0, alerts: 0 }));
  return NextResponse.json({ imported: rows.length, ...push });
}

/** "04-12-2026 14:50:45" (dd-mm-yyyy, CET) → epoch ms. */
function parseDate(s: string) {
  const m = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2}):(\d{2})/.exec(s);
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4] - 1, +m[5], +m[6]) : 0;
}
