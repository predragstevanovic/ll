import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { RuleProfile, ScanView } from "./types";

/** L1: IndexedDB. Re-opening a scan or browsing history never touches the network. */

export const MAX_SCANS = 1000;

/** Account sync: told which products changed on this device ("*" = everything was cleared). */
let hook: ((hashes: string[] | "*") => void) | null = null;
export const setL1Hook = (h: ((hashes: string[] | "*") => void) | null) => { hook = h; };

interface LabelLensDB extends DBSchema {
  scans: { key: string; value: ScanView & { key: string }; indexes: { savedAt: number } };
  profile: { key: string; value: RuleProfile };
}

let dbPromise: Promise<IDBPDatabase<LabelLensDB>> | null = null;

function db() {
  dbPromise ??= openDB<LabelLensDB>("labellens", 1, {
    upgrade(d) {
      d.createObjectStore("scans", { keyPath: "key" }).createIndex("savedAt", "savedAt");
      d.createObjectStore("profile");
    },
  });
  return dbPromise;
}

export const l1Key = (dHash: string, ruleVersion: number) => `${dHash}:rv:${ruleVersion}`;

export async function getScan(dHash: string, ruleVersion: number): Promise<ScanView | undefined> {
  return (await db()).get("scans", l1Key(dHash, ruleVersion));
}

export async function putScan(scan: ScanView, ruleVersion: number, remote = false) {
  if (!remote) hook?.([scan.clientHash]);
  const d = await db();
  await d.put("scans", { ...scan, key: l1Key(scan.clientHash, ruleVersion) });
  const count = await d.count("scans");
  if (count > MAX_SCANS) {
    const tx = d.transaction("scans", "readwrite");
    let cursor = await tx.store.index("savedAt").openCursor();
    let toDelete = count - MAX_SCANS;
    while (cursor && toDelete-- > 0) {
      await cursor.delete();
      cursor = await cursor.continue();
    }
    await tx.done;
  }
}

export async function recentScans(limit = MAX_SCANS): Promise<ScanView[]> {
  const all = await (await db()).getAllFromIndex("scans", "savedAt");
  return all.reverse().slice(0, limit);
}

/** Remove scans by their storage key (every rule version of a product shares the clientHash). */
export async function deleteScans(clientHashes: string[], remote = false) {
  if (!remote) hook?.(clientHashes);
  const d = await db();
  const want = new Set(clientHashes);
  const tx = d.transaction("scans", "readwrite");
  let cursor = await tx.store.openCursor();
  while (cursor) {
    if (want.has(cursor.value.clientHash)) await cursor.delete();
    cursor = await cursor.continue();
  }
  await tx.done;
}

export async function clearScans(remote = false) {
  if (!remote) hook?.("*");
  await (await db()).clear("scans");
}

/** The newest stored evaluation of each product (any rule version), with that version. */
export async function latestByHash(): Promise<Map<string, { scan: ScanView; rv: number }>> {
  const all = await (await db()).getAll("scans");
  const out = new Map<string, { scan: ScanView; rv: number }>();
  for (const v of all) {
    const prev = out.get(v.clientHash);
    if (prev && prev.scan.savedAt >= v.savedAt) continue;
    const { key, ...scan } = v;
    out.set(v.clientHash, { scan: scan as ScanView, rv: Number(key.split(":rv:")[1] ?? 0) || 0 });
  }
  return out;
}

export async function loadProfile(): Promise<RuleProfile | undefined> {
  return (await db()).get("profile", "rules");
}

export async function saveProfile(p: RuleProfile) {
  await (await db()).put("profile", p, "rules");
}
