"use client";

import { useSyncExternalStore } from "react";

/**
 * Where the shopper is. Decides which languages the on-device label reader
 * loads, which country's shelves the alternatives come from, and which
 * national front-of-pack guideline is suggested as a preset. Barcode lookup
 * itself is worldwide (Open Food Facts covers 150+ countries).
 */
export interface Country {
  code: string;
  flag: string;
  name: string;
  /** Tesseract language data to load besides English. */
  ocr: string[];
  /** Open Food Facts country tag (countries_tags_en). */
  off: string;
  /** Suggested preset id from rules.ts. */
  guideline: string;
}

export const COUNTRIES: Country[] = [
  { code: "RS", flag: "🇷🇸", name: "Srbija", ocr: ["srp_latn"], off: "serbia", guideline: "balanced" },
  { code: "HR", flag: "🇭🇷", name: "Hrvatska", ocr: ["hrv"], off: "croatia", guideline: "balanced" },
  { code: "BA", flag: "🇧🇦", name: "Bosna i Hercegovina", ocr: ["bos", "hrv"], off: "bosnia-and-herzegovina", guideline: "balanced" },
  { code: "ME", flag: "🇲🇪", name: "Crna Gora", ocr: ["srp_latn"], off: "montenegro", guideline: "balanced" },
  { code: "SI", flag: "🇸🇮", name: "Slovenija", ocr: ["slv"], off: "slovenia", guideline: "balanced" },
  { code: "DE", flag: "🇩🇪", name: "Deutschland", ocr: ["deu"], off: "germany", guideline: "nutri-score" },
  { code: "AT", flag: "🇦🇹", name: "Österreich", ocr: ["deu"], off: "austria", guideline: "balanced" },
  { code: "CH", flag: "🇨🇭", name: "Schweiz / Suisse", ocr: ["deu", "fra", "ita"], off: "switzerland", guideline: "nutri-score" },
  { code: "NL", flag: "🇳🇱", name: "Nederland", ocr: ["nld"], off: "netherlands", guideline: "nutri-score" },
  { code: "BE", flag: "🇧🇪", name: "België / Belgique", ocr: ["nld", "fra"], off: "belgium", guideline: "nutri-score" },
  { code: "FR", flag: "🇫🇷", name: "France", ocr: ["fra"], off: "france", guideline: "nutri-score" },
  { code: "ES", flag: "🇪🇸", name: "España", ocr: ["spa"], off: "spain", guideline: "nutri-score" },
  { code: "PT", flag: "🇵🇹", name: "Portugal", ocr: ["por"], off: "portugal", guideline: "balanced" },
  { code: "IT", flag: "🇮🇹", name: "Italia", ocr: ["ita"], off: "italy", guideline: "balanced" },
  { code: "PL", flag: "🇵🇱", name: "Polska", ocr: ["pol"], off: "poland", guideline: "balanced" },
  { code: "CZ", flag: "🇨🇿", name: "Česko", ocr: ["ces"], off: "czech-republic", guideline: "balanced" },
  { code: "HU", flag: "🇭🇺", name: "Magyarország", ocr: ["hun"], off: "hungary", guideline: "balanced" },
  { code: "RO", flag: "🇷🇴", name: "România", ocr: ["ron"], off: "romania", guideline: "balanced" },
  { code: "GR", flag: "🇬🇷", name: "Ελλάδα", ocr: ["ell"], off: "greece", guideline: "balanced" },
  { code: "SE", flag: "🇸🇪", name: "Sverige", ocr: ["swe"], off: "sweden", guideline: "balanced" },
  { code: "DK", flag: "🇩🇰", name: "Danmark", ocr: ["dan"], off: "denmark", guideline: "balanced" },
  { code: "GB", flag: "🇬🇧", name: "United Kingdom", ocr: [], off: "united-kingdom", guideline: "balanced" },
  { code: "IE", flag: "🇮🇪", name: "Ireland", ocr: [], off: "ireland", guideline: "balanced" },
  { code: "US", flag: "🇺🇸", name: "United States", ocr: [], off: "united-states", guideline: "warning-labels" },
  { code: "CA", flag: "🇨🇦", name: "Canada", ocr: ["fra"], off: "canada", guideline: "warning-labels" },
  { code: "MX", flag: "🇲🇽", name: "México", ocr: ["spa"], off: "mexico", guideline: "warning-labels" },
  { code: "AU", flag: "🇦🇺", name: "Australia", ocr: [], off: "australia", guideline: "balanced" },
  { code: "TR", flag: "🇹🇷", name: "Türkiye", ocr: ["tur"], off: "turkey", guideline: "balanced" },
];

const KEY = "ll-country";
const BY_LOCALE: Record<string, string> = { sr: "RS", hr: "HR", bs: "BA", sl: "SI", de: "DE", nl: "NL", fr: "FR", es: "ES", pt: "PT", it: "IT", pl: "PL", cs: "CZ", hu: "HU", ro: "RO", el: "GR", sv: "SE", da: "DK", tr: "TR" };

function guess(): string {
  for (const l of navigator.languages ?? [navigator.language]) {
    const region = l.split("-")[1]?.toUpperCase();
    if (region && COUNTRIES.some((c) => c.code === region)) return region;
    const byLang = BY_LOCALE[l.split("-")[0]];
    if (byLang) return byLang;
  }
  return "RS";
}

const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => { listeners.add(cb); return () => listeners.delete(cb); };

function current(): string {
  const v = localStorage.getItem(KEY);
  return v && COUNTRIES.some((c) => c.code === v) ? v : guess();
}

export function setCountry(code: string) {
  localStorage.setItem(KEY, code);
  listeners.forEach((l) => l());
}

export const countryOf = (code: string) => COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0];

/** Current country outside React (OCR, search). */
export const getCountry = (): Country => countryOf(typeof window === "undefined" ? "RS" : current());

export function useCountry(): Country {
  return countryOf(useSyncExternalStore(subscribe, current, () => "RS"));
}
