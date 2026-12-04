import type { Subject } from "./subject";

// Mirrors com.labellens.api.ScanResponse on the Spring Boot backend.

export type Status = "PASS" | "WARN" | "FAIL";

export interface NutritionFacts {
  energyKcal: number | null;
  fatG: number | null;
  saturatedFatG: number | null;
  carbohydrateG: number | null;
  sugarG: number | null;
  fiberG: number | null;
  proteinG: number | null;
  saltG: number | null;
}

export interface FieldConfidence {
  productName: number;
  sugar: number;
  salt: number;
  saturatedFat: number;
  ingredients: number;
}

export interface TriggeredRule {
  ruleId: string;
  severity: Status;
  message: string;
  actual: string;
  threshold: string;
}

export interface AdditiveInfo {
  code: string;
  canonicalName: string;
  riskTier: "LOW" | "MODERATE" | "HIGH";
  summary: string;
  sourceCitation: string;
}

export interface TraceStep {
  name: string;
  outcome: string;
  ms: number;
}

export interface Trace {
  route: string;
  routeReason: string;
  modelId: string;
  cacheStatus: string;
  ruleVersion: number;
  promptVersion: string;
  imageHash: string | null;
  itemHash: string | null;
  cacheMs: number;
  llmMs: number;
  dbMs: number;
  totalMs: number;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  steps: TraceStep[];
}

export interface ScanResponse {
  scanId: string;
  state: "COMPLETE" | "PENDING_VERIFICATION";
  productName: string | null;
  nutrition: NutritionFacts;
  ingredients: string[];
  confidence: FieldConfidence;
  hitlVerified: boolean;
  status: Status | null;
  triggeredRules: TriggeredRule[];
  additives: AdditiveInfo[];
  explanation: string | null;
  trace: Trace;
  /** Present when the product came from Open Food Facts (barcode path). */
  product?: ProductMeta;
}

export interface ProductMeta {
  barcode: string;
  brand: string | null;
  imageUrl: string | null;
  nutriscore: "a" | "b" | "c" | "d" | "e" | null;
  nova: 1 | 2 | 3 | 4 | null;
  servingSize: string | null;
  servingG: number | null;
  allergens: string[];
  traces: string[];
  offUrl: string;
}

/** What the UI renders: the server response plus where it came from. */
export interface ScanView extends ScanResponse {
  source: "NETWORK" | "L1" | "DEMO" | "OFF" | "MANUAL";
  clientHash: string;
  thumbnail?: string;
  savedAt: number;
  /** What produced the verdict, so it can be re-evaluated when rules change. */
  subject?: Subject;
}

export interface RuleProfile {
  ruleVersion: number;
  maxSugarPer100g: number;
  maxSaltPer100g: number;
  maxSatFatPer100g: number;
  excludedIngredients: string[];
  dietaryTags: string[];
  /** EU-14 allergen ids (Open Food Facts naming). Evaluated on the device. */
  allergens: string[];
  avoidUltraProcessed: boolean;
  /** Total fat limit per 100 g; null = no limit. Evaluated on the device. */
  maxFatPer100g: number | null;
  /** Ingredient groups to avoid (spicy, pork, alcohol…), see AVOID in rules.ts. */
  avoid: string[];
  /** Worst acceptable Nutri-Score (official label in DE, NL, BE, FR, ES, CH); null = ignore. */
  maxNutriScore: "a" | "b" | "c" | "d" | null;
}

export interface TelemetrySummary {
  redis: "UP" | "DOWN";
  models: { extraction: string; fast: string; reasoning: string };
  promptVersion: string;
  /** ENABLED when the backend has an Anthropic key. Absent on older backends. */
  ai?: "ENABLED" | "DISABLED";
  counters: Record<string, number>;
}

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}
