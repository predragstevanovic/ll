"use client";

import type { Key, Lang } from "./i18n";
import { localeOf } from "./i18n";
import { gradeOf } from "./nutriscore";
import { ruleText } from "./ruleText";
import { teaspoons } from "./traffic";
import type { ScanView } from "./types";

type T = (k: Key, v?: Record<string, string | number>) => string;

/** Hands-free in the store: the phone says the verdict (built-in speech synthesis, free, on the device). */
export const voiceSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** Languages tried in order: Serbian phones often only have a Croatian or Bosnian voice, which reads Latin Serbian fine. */
const FALLBACK: Partial<Record<Lang, string[]>> = { sr: ["sr", "hr", "bs", "sh"] };

function pickVoice(lang: Lang): SpeechSynthesisVoice | undefined {
  const voices = speechSynthesis.getVoices();
  for (const code of FALLBACK[lang] ?? [lang]) {
    const v = voices.find((x) => x.lang.toLowerCase().startsWith(code));
    if (v) return v;
  }
  return undefined;
}

export function speak(text: string, lang: Lang, interrupt = true) {
  if (!voiceSupported() || !text) return;
  if (interrupt) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice(lang);
  if (v) u.voice = v;
  u.lang = v?.lang ?? localeOf(lang);
  u.rate = 1.05;
  speechSynthesis.speak(u);
}

export const stopSpeaking = () => voiceSupported() && speechSynthesis.cancel();

/** "No. Sugar 22 g per 100 g, your limit is 10. Nutri-Score E. About 4 teaspoons of sugar per serving." */
export function verdictSpeech(scan: ScanView, t: T): string {
  if (!scan.status) return "";
  const parts = [t(`vo.${scan.status}` as Key)];
  if (scan.productName) parts.push(scan.productName);
  const hits = scan.triggeredRules.filter((r) => r.severity !== "PASS").sort((a, b) => (a.severity === "FAIL" ? -1 : 0) - (b.severity === "FAIL" ? -1 : 0));
  for (const r of hits.slice(0, 2)) parts.push(ruleText(r, t).replace(/\s*\/\s*100\s*g/g, ` ${t("vo.per100")}`));
  if (hits.length > 2) parts.push(t("vo.more", { n: hits.length - 2 }));
  const g = gradeOf(scan);
  if (g) parts.push(`Nutri-Score ${g.grade.toUpperCase()}`);
  const servingG = scan.product?.servingG;
  const sugar = scan.nutrition?.sugarG;
  if (servingG && sugar) {
    const tsp = Math.round(teaspoons((sugar * servingG) / 100));
    if (tsp >= 1) parts.push(t("vo.tsp", { n: tsp }));
  }
  return parts.map((p) => p.trim().replace(/[.!]+$/, "")).join(". ") + ".";
}
