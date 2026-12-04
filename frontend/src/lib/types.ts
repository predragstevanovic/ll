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
}

/** What the UI renders: the server response plus where it came from. */
export interface ScanView extends ScanResponse {
  source: "NETWORK" | "L1" | "DEMO";
  clientHash: string;
  thumbnail?: string;
  savedAt: number;
}

export interface RuleProfile {
  ruleVersion: number;
  maxSugarPer100g: number;
  maxSaltPer100g: number;
  maxSatFatPer100g: number;
  excludedIngredients: string[];
  dietaryTags: string[];
}

export interface TelemetrySummary {
  redis: "UP" | "DOWN";
  models: { extraction: string; fast: string; reasoning: string };
  promptVersion: string;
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
