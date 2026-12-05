import webpush from "web-push";
import { adminFetch } from "./verify";

/** Web Push for alerts not yet pushed (VAPID keys from the environment; without them, nothing is sent). */
export async function pushPending(): Promise<{ sent: number; alerts: number }> {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  const ar = await adminFetch(`/rest/v1/alerts?select=id,user_id,kind,title,body,barcode&pushed_at=is.null&created_at=gte.${new Date(Date.now() - 3 * 86_400_000).toISOString()}&limit=500`);
  const alerts = ar.ok ? ((await ar.json()) as { id: string; user_id: string; kind: string; title: string; body: string | null; barcode: string | null }[]) : [];
  if (!alerts.length) return { sent: 0, alerts: 0 };
  let sent = 0;
  if (pub && priv) {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:alerts@labellens.app", pub, priv);
    const users = [...new Set(alerts.map((a) => a.user_id))];
    const sr = await adminFetch(`/rest/v1/push_subscriptions?select=endpoint,user_id,p256dh,auth,lang&user_id=in.(${users.join(",")})`);
    const subs = sr.ok ? ((await sr.json()) as { endpoint: string; user_id: string; p256dh: string; auth: string; lang: string | null }[]) : [];
    for (const a of alerts) {
      for (const s of subs.filter((x) => x.user_id === a.user_id)) {
        const srb = (s.lang ?? "sr") === "sr";
        const title = a.kind === "recall" ? (srb ? "Opoziv proizvoda koji imaš" : "Recall of a product you have") : (srb ? "Promenjena deklaracija" : "Label changed");
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify({ title, body: `${a.title}${a.body ? ` · ${a.body}` : ""}`.slice(0, 240), tag: a.id, url: "/?alerts=1" }), { TTL: 86_400 });
          sent++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await adminFetch(`/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: "DELETE" });
        }
      }
    }
  }
  await adminFetch(`/rest/v1/alerts?id=in.(${alerts.map((a) => a.id).join(",")})`, { method: "PATCH", body: JSON.stringify({ pushed_at: new Date().toISOString() }) });
  return { sent, alerts: alerts.length };
}
