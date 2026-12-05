"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import {
  Camera, Check, CheckSquare, ChevronDown, Clock, Layers, FilePlus2, FolderPlus, Hash, MoreHorizontal, Pencil, Plus, ScanBarcode, Search,
  Square, Star, Trash2, Users, X,
} from "lucide-react";
import { ProgramShare, SyncBadge } from "@/components/sync/ProgramShare";
import { ShoppingButton } from "@/components/shopping/ShoppingList";
import { useSyncStatus } from "@/lib/sync";
import { COLORS, MAIN, collections, isStarter, spaceOf, useCollections, type Collection, type ScanMeta, type Space } from "@/lib/collections";
import { localeOf, useT, type Key } from "@/lib/i18n";
import { itemKey, report, useReport } from "@/lib/report";
import { gradeOf } from "@/lib/nutriscore";
import type { RuleProfile, ScanView, Status } from "@/lib/types";

type Filter = "all" | Status | "fav";
type Sort = "new" | "old" | "name" | "worst";
const RANK: Record<Status, number> = { FAIL: 0, WARN: 1, PASS: 2 };
const PILL: Record<Status, string> = {
  PASS: "bg-pass/12 text-pass border-pass/30",
  WARN: "bg-warn/12 text-warn border-warn/30",
  FAIL: "bg-fail/12 text-fail border-fail/30",
};
const NUTRI: Record<string, string> = { a: "#038141", b: "#85bb2f", c: "#fecb02", d: "#ee8100", e: "#e63e11" };

interface Props {
  scans: ScanView[];
  rules: RuleProfile;
  onOpen: (s: ScanView) => void;
  onRemove: (hashes: string[]) => void;
  onClear: () => void;
  onScan: () => void;
  onManual: () => void;
  onBarcode: (code: string) => void;
}

/**
 * The device's product history, as a small workspace: search, filter, sort,
 * the user's own groups, favourites, notes, and bulk actions.
 */
export function RecentScans({ scans: raw, rules, onOpen, onRemove, onClear, onScan, onManual, onBarcode }: Props) {
  const { t, lang } = useT();
  const synced = useSyncStatus() !== "off";
  const { collections: rawCols, meta, spaces: userSpaces = [], active: activeRaw } = useCollections();
  const cols = useMemo(() => rawCols.map((c) => (isStarter(c) ? { ...c, name: t(`rs.def.${c.id}` as Key) } : c)), [rawCols, t]);
  const spaces: Space[] = useMemo(() => [{ id: MAIN, name: t("rs.mainSpace"), color: "#a0f110" }, ...userSpaces], [userSpaces, t]);
  const active = spaces.some((x) => x.id === activeRaw) ? activeRaw! : MAIN;
  const [spaceEditor, setSpaceEditor] = useState<Space | "new" | null>(null);
  const { items: reportItems } = useReport();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [col, setCol] = useState<string | "all">("all");
  const [sort, setSort] = useState<Sort>("new");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<ScanView | null>(null);
  const [colEditor, setColEditor] = useState<Collection | "new" | null>(null);
  const [toast, setToast] = useState("");

  // One card per product: the newest evaluation wins.
  const unique = useMemo(() => {
    const seen = new Set<string>();
    return raw.filter((s) => (seen.has(s.clientHash) ? false : (seen.add(s.clientHash), true)));
  }, [raw]);
  const perSpace = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of unique) { const k = spaceOf(meta[s.clientHash]); m.set(k, (m.get(k) ?? 0) + 1); }
    return m;
  }, [unique, meta]);
  const scans = useMemo(() => unique.filter((s) => spaceOf(meta[s.clientHash]) === active), [unique, meta, active]);
  const inReport = useMemo(() => new Set(reportItems.map((i) => i.key)), [reportItems]);
  const nameOf = (s: ScanView) => meta[s.clientHash]?.name || s.productName || t("rs.unnamed");

  const counts = useMemo(() => {
    const c = { PASS: 0, WARN: 0, FAIL: 0, fav: 0 } as Record<Status | "fav", number>;
    for (const s of scans) { if (s.status) c[s.status]++; if (meta[s.clientHash]?.fav) c.fav++; }
    return c;
  }, [scans, meta]);
  const perCol = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of scans) { const c = meta[s.clientHash]?.col; if (c) m.set(c, (m.get(c) ?? 0) + 1); }
    return m;
  }, [scans, meta]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = scans.filter((s) => {
      const m = meta[s.clientHash];
      if (filter === "fav" ? !m?.fav : filter !== "all" && s.status !== filter) return false;
      if (col !== "all" && m?.col !== col) return false;
      if (!needle) return true;
      return [nameOf(s), s.product?.brand, s.product?.barcode, m?.note].some((x) => x?.toLowerCase().includes(needle));
    });
    const by: Record<Sort, (a: ScanView, b: ScanView) => number> = {
      new: (a, b) => b.savedAt - a.savedAt,
      old: (a, b) => a.savedAt - b.savedAt,
      name: (a, b) => nameOf(a).localeCompare(nameOf(b), lang),
      worst: (a, b) => RANK[a.status ?? "WARN"] - RANK[b.status ?? "WARN"] || b.savedAt - a.savedAt,
    };
    return list.sort(by[sort]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nameOf only reads meta/t
  }, [scans, meta, q, filter, col, sort, lang, t]);

  const flash = (m: string) => { setToast(m); window.setTimeout(() => setToast(""), 2200); };
  const toggle = (h: string) => setSelected((s) => { const n = new Set(s); if (n.has(h)) n.delete(h); else n.add(h); return n; });
  const chosen = scans.filter((s) => selected.has(s.clientHash));
  const endSelect = () => { setSelecting(false); setSelected(new Set()); };

  const addToReport = (list: ScanView[]) => flash(t("rs.added", { n: report.addMany(list, rules) }));
  const remove = (list: ScanView[]) => {
    if (!list.length || !confirm(t("rs.deleteQ", { n: list.length }))) return;
    const hashes = list.map((s) => s.clientHash);
    collections.forget(hashes);
    onRemove(hashes);
    endSelect();
  };
  const clearAll = () => {
    if (!confirm(t("rs.clearQ"))) return;
    if (active === MAIN && userSpaces.length === 0) { collections.forgetAll(); onClear(); }
    else { const hashes = scans.map((s) => s.clientHash); collections.forget(hashes); onRemove(hashes); }
    endSelect();
  };
  const switchTo = (id: string) => { collections.switchSpace(id); setCol("all"); setFilter("all"); setQ(""); endSelect(); };

  return (
    <div className="relative">
      {/* ── head ── */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-ink-faint"><Clock className="size-3.5" /> {synced ? t("sy.kicker") : t("rs.kicker")}</div>
          <h3 className="mt-2 font-display text-3xl font-bold tracking-[-0.035em] text-ink md:text-4xl">
            {t("rs.heading")} <span className="text-ink-faint num">{scans.length}</span>
          </h3>
          <SpaceSwitcher spaces={spaces} active={active} counts={perSpace} onSwitch={switchTo} onNew={() => setSpaceEditor("new")} onEdit={(sp) => setSpaceEditor(sp)} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <ShoppingButton space={active} onOpen={() => window.dispatchEvent(new Event("ll:list"))} />
            <SyncBadge space={spaces.find((x) => x.id === active)} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AddMenu onScan={onScan} onManual={onManual} onBarcode={onBarcode} onNewSpace={() => setSpaceEditor("new")} onNewGroup={() => setColEditor("new")} />
          {scans.length > 0 && (
            <button onClick={() => (selecting ? endSelect() : setSelecting(true))} className={clsx("btn-ghost h-10 px-4 text-[14px]", selecting && "border-signal")}>
              <CheckSquare className="size-4" /> {selecting ? t("rs.done") : t("rs.select")}
            </button>
          )}
          {scans.length > 0 && <MoreMenu onAddAll={() => addToReport(scans)} onClear={clearAll} />}
        </div>
      </div>

      {scans.length > 0 && (
        <>
          {/* ── stats ── */}
          <div className="mt-6 grid grid-cols-3 gap-2 md:gap-3">
            {(["PASS", "WARN", "FAIL"] as const).map((s) => (
              <button key={s} onClick={() => setFilter((f) => (f === s ? "all" : s))} className={clsx("spot flex items-center justify-between gap-2 px-3 py-3 text-left transition md:px-4", filter === s && "!border-signal")}>
                <span className="min-w-0">
                  <span className={clsx("block font-display text-2xl font-bold num md:text-3xl", s === "PASS" ? "text-pass" : s === "WARN" ? "text-warn" : "text-fail")}>{counts[s]}</span>
                  <span className="block text-[11px] leading-tight text-ink-dim sm:text-[12px] md:text-[13px]">{t(`rep.s.${s}`)}</span>
                </span>
                <span className="hidden h-10 w-1.5 overflow-hidden rounded-full bg-line sm:block">
                  <motion.span className={clsx("block w-full rounded-full", s === "PASS" ? "bg-pass" : s === "WARN" ? "bg-warn" : "bg-fail")} initial={{ height: 0 }} animate={{ height: `${scans.length ? (counts[s] / scans.length) * 100 : 0}%` }} />
                </span>
              </button>
            ))}
          </div>

          {/* ── toolbar ── */}
          <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-center">
            <label className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("rs.search")} className="h-11 w-full rounded-full border border-line bg-panel pl-11 pr-10 text-[14px] text-ink placeholder:text-ink-faint focus:border-signal focus:outline-none" />
              {q && <button onClick={() => setQ("")} aria-label={t("close")} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink"><X className="size-4" /></button>}
            </label>
            <div className="flex items-center gap-2">
              <button onClick={() => setFilter((f) => (f === "fav" ? "all" : "fav"))} className={clsx("flex h-11 items-center gap-1.5 rounded-full border px-4 text-[14px] transition", filter === "fav" ? "border-signal bg-signal/15 text-ink" : "border-line text-ink-dim hover:text-ink")}>
                <Star className={clsx("size-4", filter === "fav" && "fill-current text-signal-ink")} /> {counts.fav}
              </button>
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={t("rs.sort")} className="h-11 flex-1 rounded-full border border-line bg-panel px-4 text-[14px] text-ink md:flex-none">
                {(["new", "old", "name", "worst"] as const).map((s) => <option key={s} value={s}>{t(`rs.sort.${s}`)}</option>)}
              </select>
            </div>
          </div>

          {/* ── groups ── */}
          <div className="-mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
            <Chip active={col === "all"} onClick={() => setCol("all")}>{t("rs.allGroups")} <span className="text-ink-faint">{scans.length}</span></Chip>
            {cols.map((c) => (
              <Chip key={c.id} active={col === c.id} onClick={() => setCol(col === c.id ? "all" : c.id)} onEdit={() => setColEditor(c)} editLabel={t("adm.edit")}>
                <span className="size-2.5 rounded-full" style={{ background: c.color }} /> {c.name} <span className="text-ink-faint">{perCol.get(c.id) ?? 0}</span>
              </Chip>
            ))}
            <button onClick={() => setColEditor("new")} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-line-strong px-3.5 text-[13px] text-ink-dim transition hover:border-signal hover:text-ink">
              <FolderPlus className="size-4" /> {t("rs.newGroup")}
            </button>
          </div>
        </>
      )}

      {/* ── grid ── */}
      {scans.length === 0 ? (
        <Empty onScan={onScan} onManual={onManual} />
      ) : visible.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-dashed border-line px-5 py-10 text-center text-[14px] text-ink-faint">{t("rs.noMatch")}</p>
      ) : (
        <motion.ul layout className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <AnimatePresence initial={false}>
            {visible.map((s) => (
              <Card
                key={s.clientHash}
                s={s}
                name={nameOf(s)}
                m={meta[s.clientHash]}
                col={cols.find((c) => c.id === meta[s.clientHash]?.col)}
                selecting={selecting}
                selected={selected.has(s.clientHash)}
                inReport={inReport.has(itemKey(s))}
                onOpen={() => (selecting ? toggle(s.clientHash) : onOpen(s))}
                onEdit={() => setEditing(s)}
                onFav={() => collections.setMeta([s.clientHash], { fav: !meta[s.clientHash]?.fav })}
                onReport={() => addToReport([s])}
                onDelete={() => remove([s])}
              />
            ))}
          </AnimatePresence>
        </motion.ul>
      )}

      {/* ── bulk bar ── */}
      <AnimatePresence>
        {selecting && (
          <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} className="sticky bottom-24 z-30 mt-5 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-[var(--glass)] p-2.5 shadow-[0_20px_60px_-20px_rgb(0_0_0/0.5)] backdrop-blur-xl md:bottom-6">
            <button onClick={() => setSelected(selected.size === visible.length ? new Set() : new Set(visible.map((s) => s.clientHash)))} className="h-9 rounded-full px-3 text-[13px] text-ink-dim hover:text-ink">
              {selected.size === visible.length ? t("rs.none") : t("rs.all")}
            </button>
            <span className="px-1 font-mono text-[12px] text-ink num">{t("rs.selected", { n: selected.size })}</span>
            <span className="flex-1" />
            <button disabled={!chosen.length} onClick={() => { addToReport(chosen); endSelect(); }} className="btn-ghost h-9 px-3 text-[13px]"><FilePlus2 className="size-4" /> <span className="hidden sm:inline">{t("act.addReport")}</span></button>
            <select disabled={!chosen.length} value="" onChange={(e) => { collections.setMeta(chosen.map((s) => s.clientHash), { col: e.target.value === "-" ? undefined : e.target.value }); flash(t("rs.moved", { n: chosen.length })); endSelect(); }} className="h-9 rounded-full border border-line bg-panel px-3 text-[13px] text-ink">
              <option value="" disabled>{t("rs.moveTo")}</option>
              {cols.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value="-">{t("rs.noGroup")}</option>
            </select>
            {spaces.length > 1 && (
              <select disabled={!chosen.length} value="" onChange={(e) => { collections.setMeta(chosen.map((s) => s.clientHash), { space: e.target.value === MAIN ? undefined : e.target.value }); flash(t("rs.moved", { n: chosen.length })); endSelect(); }} className="h-9 rounded-full border border-line bg-panel px-3 text-[13px] text-ink">
                <option value="" disabled>{t("rs.moveToSpace")}</option>
                {spaces.filter((x) => x.id !== active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            )}
            <button disabled={!chosen.length} onClick={() => remove(chosen)} className="flex h-9 items-center gap-1.5 rounded-full bg-fail/15 px-3 text-[13px] text-fail disabled:opacity-40"><Trash2 className="size-4" /> <span className="hidden sm:inline">{t("adm.delete")}</span></button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="pointer-events-none fixed bottom-28 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-[13px] text-canvas shadow-lg">
            <Check className="mr-1.5 inline size-4" />{toast}
          </motion.div>
        )}
      </AnimatePresence>

      <EditSheet scan={editing} meta={editing ? meta[editing.clientHash] : undefined} cols={cols} spaces={spaces} name={editing ? nameOf(editing) : ""} onClose={() => setEditing(null)} />
      <GroupEditor kind="group" value={colEditor} onClose={() => setColEditor(null)} onDeleted={(id) => { if (col === id) setCol("all"); }} />
      <GroupEditor kind="space" value={spaceEditor} onClose={() => setSpaceEditor(null)} onDeleted={() => undefined} />
    </div>
  );
}

function Chip({ active, onClick, onEdit, editLabel, children }: { active: boolean; onClick: () => void; onEdit?: () => void; editLabel?: string; children: React.ReactNode }) {
  return (
    <span className={clsx("group flex h-9 shrink-0 items-center rounded-full border text-[13px] transition", active ? "border-signal bg-signal/15 text-ink" : "border-line text-ink-dim hover:text-ink")}>
      <button onClick={onClick} className="flex h-full items-center gap-1.5 pl-3.5 pr-3">{children}</button>
      {onEdit && active && (
        <button onClick={onEdit} aria-label={editLabel} className="-ml-1 mr-1.5 flex size-6 items-center justify-center rounded-full text-ink-dim hover:bg-ink/10 hover:text-ink"><Pencil className="size-3.5" /></button>
      )}
    </span>
  );
}

function Card({ s, name, m, col, selecting, selected, inReport, onOpen, onEdit, onFav, onReport, onDelete }: {
  s: ScanView; name: string; m?: ScanMeta; col?: Collection; selecting: boolean; selected: boolean; inReport: boolean;
  onOpen: () => void; onEdit: () => void; onFav: () => void; onReport: () => void; onDelete: () => void;
}) {
  const { t, lang } = useT();
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menu]);
  const img = s.thumbnail ?? s.product?.imageUrl ?? undefined;
  const g = gradeOf(s);
  const ns = g?.grade;
  return (
    <motion.li
      layout
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.94 }}
      transition={{ duration: 0.25 }}
      className={clsx("group relative rounded-2xl border bg-panel transition", selected ? "border-signal shadow-[0_0_0_3px_rgb(160_241_16/0.2)]" : "border-line hover:border-line-strong")}
    >
      <button onClick={onOpen} className="flex w-full items-start gap-3.5 p-3.5 pr-12 text-left">
        <span className="relative shrink-0">
          {img ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img} alt="" className="size-16 rounded-xl border border-line bg-white object-contain" />
          ) : (
            <span className="flex size-16 items-center justify-center rounded-xl border border-line bg-panel-2 font-display text-2xl font-bold text-ink-faint">{name[0]?.toUpperCase()}</span>
          )}
          {selecting && (
            <span className="absolute -left-1.5 -top-1.5 rounded-md bg-panel">{selected ? <CheckSquare className="size-5 text-signal-ink" /> : <Square className="size-5 text-ink-faint" />}</span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[15px] font-medium leading-snug text-ink">{name}</span>
          <span className="mt-0.5 block truncate text-[12px] text-ink-faint">{[s.product?.brand, s.product?.barcode].filter(Boolean).join(" · ") || t("v.manual")}</span>
          <span className="mt-2 flex flex-wrap items-center gap-1.5">
            {s.status && <span className={clsx("rounded-full border px-2 py-0.5 text-[11px] font-medium", PILL[s.status])}>{t(`rep.s.${s.status}`)}</span>}
            {ns && <span title={`Nutri-Score ${ns.toUpperCase()}${g?.estimated ? ` (${t("ns.est")})` : ""}`} className={clsx("rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white", g?.estimated && "opacity-80")} style={{ background: NUTRI[ns] }}>{ns}{g?.estimated && "*"}</span>}
            {col && <span className="flex items-center gap-1 text-[11px] text-ink-dim"><span className="size-2 rounded-full" style={{ background: col.color }} />{col.name}</span>}
            {inReport && <span className="flex items-center gap-1 text-[11px] text-signal-ink"><Check className="size-3" />{t("act.inReport")}</span>}
          </span>
          {m?.note && <span className="mt-1.5 line-clamp-2 block text-[12px] italic text-ink-dim">“{m.note}”</span>}
          <span className="mt-1.5 block font-mono text-[10px] text-ink-faint num">
            {new Date(s.savedAt).toLocaleString(localeOf(lang), { dateStyle: "medium", timeStyle: "short" })}
          </span>
        </span>
      </button>

      <div ref={ref} className="absolute right-2 top-2 flex flex-col items-center gap-1">
        <button onClick={onFav} aria-label={t("rs.fav")} className="flex size-8 items-center justify-center rounded-full text-ink-faint transition hover:bg-ink/5 hover:text-ink">
          <Star className={clsx("size-4", m?.fav && "fill-signal text-signal-ink")} />
        </button>
        <button onClick={() => setMenu((o) => !o)} aria-label={t("rs.actions")} aria-expanded={menu} className="flex size-8 items-center justify-center rounded-full text-ink-faint transition hover:bg-ink/5 hover:text-ink">
          <MoreHorizontal className="size-4" />
        </button>
        <AnimatePresence>
          {menu && (
            <motion.div initial={{ opacity: 0, scale: 0.95, y: -4 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.15 }} className="absolute right-0 top-[4.5rem] z-20 w-52 origin-top-right rounded-2xl border border-line bg-panel p-1.5 shadow-[0_20px_60px_-20px_rgb(0_0_0/0.45)]">
              <MenuItem icon={FilePlus2} onClick={() => { setMenu(false); onReport(); }} disabled={inReport}>{inReport ? t("act.inReport") : t("act.addReport")}</MenuItem>
              <MenuItem icon={Pencil} onClick={() => { setMenu(false); onEdit(); }}>{t("rs.edit")}</MenuItem>
              <MenuItem icon={Trash2} danger onClick={() => { setMenu(false); onDelete(); }}>{t("adm.delete")}</MenuItem>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.li>
  );
}

function MenuItem({ icon: Icon, children, onClick, danger, disabled }: { icon: typeof Star; children: React.ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className={clsx("flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[14px] transition disabled:opacity-50", danger ? "text-fail hover:bg-fail/10" : "text-ink-dim hover:bg-panel-2 hover:text-ink")}>
      <Icon className="size-4" /> {children}
    </button>
  );
}

function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  return { open, setOpen, ref };
}

function AddMenu({ onScan, onManual, onBarcode, onNewSpace, onNewGroup }: { onScan: () => void; onManual: () => void; onBarcode: (c: string) => void; onNewSpace: () => void; onNewGroup: () => void }) {
  const { t } = useT();
  const { open, setOpen, ref } = usePopover();
  const [code, setCode] = useState("");
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="btn-signal h-10 px-4 text-[14px]"><Plus className="size-4" /> {t("rs.add")}</button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.97 }} transition={{ duration: 0.16 }} className="absolute left-0 top-12 z-30 w-72 origin-top-left rounded-2xl border border-line bg-panel p-2 shadow-[0_20px_60px_-20px_rgb(0_0_0/0.45)] md:left-auto md:right-0 md:origin-top-right">
            <MenuItem icon={ScanBarcode} onClick={() => { setOpen(false); onScan(); }}>{t("dock.scan")}</MenuItem>
            <MenuItem icon={Camera} onClick={() => { setOpen(false); onManual(); }}>{t("cap.manual")}</MenuItem>
            <div className="my-1 h-px bg-line" />
            <MenuItem icon={Layers} onClick={() => { setOpen(false); onNewSpace(); }}>{t("rs.newSpace")}</MenuItem>
            <MenuItem icon={FolderPlus} onClick={() => { setOpen(false); onNewGroup(); }}>{t("rs.newGroup")}</MenuItem>
            <form
              onSubmit={(e) => { e.preventDefault(); const c = code.replace(/\D/g, ""); if (c.length >= 8) { setOpen(false); setCode(""); onBarcode(c); } }}
              className="mt-1 flex items-center gap-1.5 rounded-xl border border-line bg-canvas p-1 pl-3"
            >
              <Hash className="size-4 shrink-0 text-ink-faint" />
              <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" placeholder={t("cap.typePh")} className="h-9 min-w-0 flex-1 bg-transparent text-[14px] text-ink placeholder:text-ink-faint focus:outline-none" />
              <button type="submit" className="flex size-9 items-center justify-center rounded-lg bg-signal text-carbon" aria-label={t("cap.lookup")}><Check className="size-4" /></button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function MoreMenu({ onAddAll, onClear }: { onAddAll: () => void; onClear: () => void }) {
  const { t } = useT();
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-label={t("rs.actions")} aria-expanded={open} className="flex size-10 items-center justify-center rounded-full border border-line text-ink-dim transition hover:text-ink"><MoreHorizontal className="size-4" /></button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.97 }} transition={{ duration: 0.16 }} className="absolute right-0 top-12 z-30 w-60 origin-top-right rounded-2xl border border-line bg-panel p-1.5 shadow-[0_20px_60px_-20px_rgb(0_0_0/0.45)]">
            <MenuItem icon={FilePlus2} onClick={() => { setOpen(false); onAddAll(); }}>{t("rs.addAll")}</MenuItem>
            <MenuItem icon={Trash2} danger onClick={() => { setOpen(false); onClear(); }}>{t("rs.clear")}</MenuItem>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const { t } = useT();
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[60] flex items-end justify-center bg-carbon/50 backdrop-blur-sm md:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div
            role="dialog"
            aria-modal
            aria-label={title}
            initial={{ y: 60, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 60, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[1.6rem] border border-line bg-panel p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-[1.6rem]"
          >
            <div className="mb-4 flex items-center justify-between">
              <h4 className="font-display text-xl font-bold tracking-[-0.02em] text-ink">{title}</h4>
              <button onClick={onClose} aria-label={t("close")} className="flex size-9 items-center justify-center rounded-full text-ink-dim hover:bg-panel-2 hover:text-ink"><X className="size-4" /></button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const FIELD = "h-11 w-full rounded-xl border border-line bg-canvas px-3.5 text-[14px] text-ink placeholder:text-ink-faint focus:border-signal focus:outline-none";

function EditSheet({ scan, meta, cols, spaces, name, onClose }: { scan: ScanView | null; meta?: ScanMeta; cols: Collection[]; spaces: Space[]; name: string; onClose: () => void }) {
  const { t } = useT();
  const [form, setForm] = useState<ScanMeta>({});
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the item being edited
    if (scan) setForm({ name: meta?.name ?? "", note: meta?.note ?? "", col: meta?.col, fav: meta?.fav, space: meta?.space });
  }, [scan, meta]);
  if (!scan) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
  const save = () => {
    collections.setMeta([scan.clientHash], { name: form.name?.trim() || undefined, note: form.note?.trim() || undefined, col: form.col || undefined, fav: form.fav, space: form.space && form.space !== MAIN ? form.space : undefined });
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={t("rs.edit")}>
      <label className="block text-[12px] text-ink-faint">{t("rs.name")}</label>
      <input value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value.slice(0, 80) })} placeholder={scan.productName ?? name} className={clsx(FIELD, "mt-1")} />
      <label className="mt-3 block text-[12px] text-ink-faint">{t("rs.group")}</label>
      <select value={form.col ?? ""} onChange={(e) => setForm({ ...form, col: e.target.value || undefined })} className={clsx(FIELD, "mt-1")}>
        <option value="">{t("rs.noGroup")}</option>
        {cols.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {spaces.length > 1 && (
        <>
          <label className="mt-3 block text-[12px] text-ink-faint">{t("rs.space")}</label>
          <select value={form.space ?? MAIN} onChange={(e) => setForm({ ...form, space: e.target.value })} className={clsx(FIELD, "mt-1")}>
            {spaces.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </>
      )}
      <label className="mt-3 block text-[12px] text-ink-faint">{t("rs.note")}</label>
      <textarea value={form.note ?? ""} onChange={(e) => setForm({ ...form, note: e.target.value.slice(0, 2000) })} rows={3} placeholder={t("rs.notePh")} className={clsx(FIELD, "mt-1 h-auto resize-none py-2.5")} />
      <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-[14px] text-ink">
        <input type="checkbox" checked={!!form.fav} onChange={(e) => setForm({ ...form, fav: e.target.checked })} className="size-4 accent-[var(--color-signal-ink)]" />
        <Star className="size-4 text-signal-ink" /> {t("rs.fav")}
      </label>
      <button onClick={save} className="btn-signal mt-5 !h-12 w-full !rounded-2xl"><Check className="size-4" /> {t("adm.update")}</button>
    </Sheet>
  );
}

function GroupEditor({ kind, value, onClose, onDeleted }: { kind: "group" | "space"; value: Collection | Space | "new" | null; onClose: () => void; onDeleted: (id: string) => void }) {
  const { t } = useT();
  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!value) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the group being edited
    setName(value === "new" ? "" : value.name);
    setColor(value === "new" ? COLORS[Math.floor(Math.random() * COLORS.length)] : value.color);
    setErr("");
  }, [value]);
  const isNew = value === "new";
  const save = () => {
    if (!name.trim()) return;
    if (kind === "space") {
      if (isNew) { if (!collections.addSpace(name, color)) { setErr(t("rs.dupSpace")); return; } }
      else if (value) collections.updateSpace(value.id, { name, color });
    } else if (isNew) { if (!collections.add(name, color)) { setErr(t("adm.dup")); return; } }
    else if (value) collections.update(value.id, { name, color });
    onClose();
  };
  return (
    <Sheet open={!!value} onClose={onClose} title={kind === "space" ? (isNew ? t("rs.newSpace") : t("rs.editSpace")) : isNew ? t("rs.newGroup") : t("rs.editGroup")}>
      {kind === "space" && <p className="mb-3 text-[13px] leading-relaxed text-ink-dim">{t("rs.spaceHint")}</p>}
      <input autoFocus value={name} onChange={(e) => { setName(e.target.value.slice(0, 40)); setErr(""); }} onKeyDown={(e) => e.key === "Enter" && save()} placeholder={kind === "space" ? t("rs.spacePh") : t("rs.groupPh")} className={FIELD} />
      <div className="mt-4 flex flex-wrap gap-2.5">
        {COLORS.map((c) => (
          <button key={c} onClick={() => setColor(c)} aria-label={c} className={clsx("size-9 rounded-full border-2 transition", color === c ? "scale-110 border-ink" : "border-transparent")} style={{ background: c }} />
        ))}
      </div>
      {err && <p className="mt-3 text-[13px] text-fail">{err}</p>}
      {kind === "space" && !isNew && value && <ProgramShare space={value as Space} onLeft={() => { onDeleted(value.id); onClose(); }} />}
      <div className="mt-5 flex gap-2">
        {!isNew && value && !(kind === "space" && (value as Space).owner === false) && (
          <button onClick={() => { if (confirm(kind === "space" ? t("rs.deleteSpaceQ", { x: value.name }) : t("adm.deleteQ", { x: value.name }))) { if (kind === "space") collections.removeSpace(value.id); else collections.remove(value.id); onDeleted(value.id); onClose(); } }} className="flex h-12 items-center gap-2 rounded-2xl bg-fail/12 px-4 text-[14px] text-fail"><Trash2 className="size-4" /> {t("adm.delete")}</button>
        )}
        <button onClick={save} disabled={!name.trim()} className="btn-signal !h-12 flex-1 !rounded-2xl"><Check className="size-4" /> {isNew ? t("rs.create") : t("adm.update")}</button>
      </div>
    </Sheet>
  );
}

function Empty({ onScan, onManual }: { onScan: () => void; onManual: () => void }) {
  const { t } = useT();
  return (
    <div className="relative mt-6 overflow-hidden rounded-[1.5rem] border border-dashed border-line-strong px-6 py-14 text-center">
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgb(160_241_16/0.12),transparent_60%)]" />
      <motion.span animate={{ y: [0, -6, 0] }} transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }} className="relative mx-auto flex size-16 items-center justify-center rounded-2xl border border-line bg-panel">
        <ScanBarcode className="size-7 text-signal-ink" />
      </motion.span>
      <p className="relative mt-5 font-display text-2xl font-bold tracking-[-0.03em] text-ink">{t("rs.emptyTitle")}</p>
      <p className="relative mx-auto mt-2 max-w-sm text-[14px] leading-relaxed text-ink-dim">{t("rs.empty")}</p>
      <div className="relative mt-6 flex flex-wrap justify-center gap-2">
        <button onClick={onScan} className="btn-signal h-11 px-5 text-[14px]"><ScanBarcode className="size-4" /> {t("dock.scan")}</button>
        <button onClick={onManual} className="btn-ghost h-11 px-5 text-[14px]"><Camera className="size-4" /> {t("cap.manual")}</button>
      </div>
    </div>
  );
}

/** The active program, with a menu to switch (and, in Recent scans, create and edit) programs. */
export function SpaceSwitcher({ spaces, active, counts, onSwitch, onNew, onEdit }: {
  spaces: Space[]; active: string; counts: Map<string, number>; onSwitch: (id: string) => void; onNew?: () => void; onEdit?: (s: Space) => void;
}) {
  const { t } = useT();
  const { open, setOpen, ref } = usePopover();
  const cur = spaces.find((x) => x.id === active) ?? spaces[0];
  return (
    <div ref={ref} className="relative mt-3">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" className="flex h-10 items-center gap-2 rounded-full border border-line bg-panel pl-3 pr-3.5 text-[14px] text-ink transition hover:border-line-strong">
        <Layers className="size-4 text-ink-faint" />
        <span className="text-ink-faint">{t("rs.space")}:</span>
        <span className="size-2.5 rounded-full" style={{ background: cur.color }} />
        <span className="max-w-[10rem] truncate font-medium">{cur.name}</span>
        {cur.shared && <Users className="size-3.5 text-signal-ink" />}
        <ChevronDown className={clsx("size-4 text-ink-faint transition", open && "rotate-180")} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="menu" initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.97 }} transition={{ duration: 0.16 }} className="absolute left-0 top-12 z-30 w-72 origin-top-left rounded-2xl border border-line bg-panel p-1.5 shadow-[0_20px_60px_-20px_rgb(0_0_0/0.45)]">
            <div className="px-3 pb-1 pt-2 font-mono text-[10px] tracking-[0.12em] text-ink-faint">{t("rs.spaces").toUpperCase()}</div>
            {spaces.map((x) => (
              <div key={x.id} className={clsx("flex items-center rounded-xl transition", x.id === active ? "bg-signal/12" : "hover:bg-panel-2")}>
                <button role="menuitemradio" aria-checked={x.id === active} onClick={() => { setOpen(false); onSwitch(x.id); }} className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2.5 text-left text-[14px] text-ink">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: x.color }} />
                  <span className="truncate">{x.name}</span>
                  {x.shared && <Users aria-label={t("sy.shared")} className="size-3.5 shrink-0 text-signal-ink" />}
                  <span className="ml-auto font-mono text-[11px] text-ink-faint num">{counts.get(x.id) ?? 0}</span>
                  {x.id === active && <Check className="size-4 shrink-0 text-signal-ink" />}
                </button>
                {x.id !== MAIN && onEdit && (
                  <button onClick={() => { setOpen(false); onEdit(x); }} aria-label={t("rs.editSpace")} className="mr-1.5 flex size-8 shrink-0 items-center justify-center rounded-full text-ink-faint hover:bg-ink/10 hover:text-ink"><Pencil className="size-3.5" /></button>
                )}
              </div>
            ))}
            {onNew && (
              <>
                <div className="my-1 h-px bg-line" />
                <MenuItem icon={Plus} onClick={() => { setOpen(false); onNew(); }}>{t("rs.newSpace")}</MenuItem>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
