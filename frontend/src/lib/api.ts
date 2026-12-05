import { currentLang } from "./i18n";
import { ApiError, type NutritionFacts, type RuleProfile, type ScanResponse, type TelemetrySummary } from "./types";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
export const apiConfigured = API_URL.length > 0;

async function call<T>(path: string, init: RequestInit): Promise<T> {
  if (!apiConfigured) throw new ApiError("API_NOT_CONFIGURED", "Backend URL is not configured", 0);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, init);
  } catch {
    throw new ApiError("NETWORK", "Can't reach the LabelLens backend. Check your connection and try again.", 0);
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(body?.code ?? `HTTP_${res.status}`, body?.message ?? `Request failed (${res.status})`, res.status);
  }
  return res.json() as Promise<T>;
}

export function analyzeLabel(image: Blob, rules: RuleProfile, question: string, signal?: AbortSignal) {
  const form = new FormData();
  form.append("image", image, "label.jpg");
  const { allergens: _a, avoidUltraProcessed: _u, maxFatPer100g: _f, avoid: _v, maxNutriScore: _n, ...serverRules } = rules; // evaluated on the device
  void _a; void _u; void _f; void _v; void _n;
  form.append("rules", new Blob([JSON.stringify(serverRules)], { type: "application/json" }));
  if (question.trim()) form.append("question", question.trim());
  form.append("lang", currentLang());
  return call<ScanResponse>("/api/v1/scans/analyze", {
    method: "POST",
    body: form,
    signal,
    headers: { "X-Rule-Version": String(rules.ruleVersion) },
  });
}

export function confirmScan(scanId: string, nutrition: NutritionFacts) {
  return call<ScanResponse>(`/api/v1/scans/${scanId}/confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nutrition }),
  });
}

export function sendFeedback(scanId: string, value: 1 | -1) {
  return call<{ stored: boolean }>(`/api/v1/scans/${scanId}/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value }),
  });
}

export function fetchTelemetry(signal?: AbortSignal) {
  return call<TelemetrySummary>("/api/v1/telemetry/summary", { signal });
}

let aiState: Promise<boolean> | null = null;

/**
 * Is the AI label reader usable? The backend can be up without an Anthropic
 * key; then photos are read on the device (OCR) instead. Asked once per load.
 */
export function aiEnabled(): Promise<boolean> {
  if (!apiConfigured) return Promise.resolve(false);
  aiState ??= fetchTelemetry()
    .then((s) => s.ai !== "DISABLED")
    .catch(() => false);
  return aiState;
}

/** The backend answered AI_UNAVAILABLE: stop sending photos to it this session. */
export function markAiOff() {
  aiState = Promise.resolve(false);
}

export interface Extracted {
  foodLabel: boolean;
  productName: string | null;
  nutrition: Partial<Record<keyof NutritionFacts, number | null>>;
  ingredients: string[];
  modelId: string;
  cached: boolean;
  ms: number;
}

/** The AI label reader only: values come back for the user to check, no verdict yet. */
export function extractLabel(image: Blob, signal?: AbortSignal) {
  const form = new FormData();
  form.append("image", image, "label.jpg");
  return call<Extracted>("/api/v1/scans/extract", { method: "POST", body: form, signal });
}

/** A question about a label the user checked; the answer is the response's explanation. */
export function askLabel(body: { productName: string; nutrition: NutritionFacts; ingredients: string[]; question: string; rules: RuleProfile }) {
  const { allergens: _a, avoidUltraProcessed: _u, maxFatPer100g: _f, avoid: _v, maxNutriScore: _n, ...serverRules } = body.rules;
  void _a; void _u; void _f; void _v; void _n;
  return call<ScanResponse>("/api/v1/scans/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, rules: serverRules, lang: currentLang() }),
  });
}

// ── shopping assistant (sign-in required: the backend checks the Supabase JWT) ──

export interface ChatTurn { role: "user" | "assistant"; text: string }
export interface AssistantReply {
  reply: string;
  steps: { tool: string; summary: string }[];
  actions: { type: "list_add"; items: string[] }[];
  model: string; ms: number; promptTokens: number; completionTokens: number;
}

export function askAssistant(messages: ChatTurn[], context: unknown, token: string, signal?: AbortSignal) {
  return call<AssistantReply>("/api/v1/assistant/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ messages, context, lang: currentLang() }),
    signal,
  });
}

export function weeklyInsight(stats: Record<string, unknown>, signal?: AbortSignal) {
  return call<{ text: string; model: string; cached: boolean }>("/api/v1/insights/weekly", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stats, lang: currentLang() }),
    signal,
  });
}

export function coachBrief(stats: Record<string, unknown>, token: string, signal?: AbortSignal) {
  return call<{ text: string; model: string; cached: boolean }>("/api/v1/coach/brief", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ stats, lang: currentLang() }),
    signal,
  });
}
