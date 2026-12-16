import { GoogleGenAI } from "@google/genai";
import {
  GEMINI_DIAGNOSIS_JSON_SCHEMA,
  geminiStructuredDiagnosisSchema,
  type DiagnosisRequest,
  type GeminiStructuredDiagnosis,
  type NetworkReportRecord,
  type RuleEngineFindings,
} from "./schemas.ts";

const GEMINI_TIMEOUT_MS = 15000;
const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";

export interface GeminiTroubleshootResult {
  diagnosis: GeminiStructuredDiagnosis;
  engine: "gemini-ai" | "deterministic-fallback";
  modelUsed: string | null;
  fallbackReason: string | null;
}

const SYSTEM_INSTRUCTION = `You are SignalSense AI, a careful, evidence-grounded mobile network troubleshooting assistant.

Strict Grounding & Honesty Rules:
1. Analyze ONLY the supplied telemetry, user symptoms, deterministic rule findings, and community report counts.
2. NEVER invent measurements, signal strength (RSRP/SINR/dBm), cell tower IDs, carrier outages, or maintenance events.
3. Explicitly distinguish observed facts (measured browser speeds/latency, user-stated symptoms) from hypotheses (possible causes).
4. Never present uncertain hypotheses as confirmed facts. Use calibrated phrasing like "may indicate", "could contribute", or "consistent with".
5. State clearly in limitationsAndUncertainty that browser tests reflect application-level HTTP performance, not official carrier RF telemetry or private infrastructure status.
6. Small numbers of community reports do NOT prove a regional carrier outage.
7. Provide practical, prioritized, safe troubleshooting steps a mobile user can actually perform.`;

export interface GeminiInteractionsClient {
  interactions: {
    create: (params: Record<string, unknown>) => Promise<{ output_text?: string | null }>;
  };
}

export async function generateTroubleshootDiagnosis(params: {
  request: DiagnosisRequest;
  findings: RuleEngineFindings;
  fallbackDiagnosis: GeminiStructuredDiagnosis;
  nearbyReports: NetworkReportRecord[];
  clientOverride?: GeminiInteractionsClient;
  timeoutMs?: number;
}): Promise<GeminiTroubleshootResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey && !params.clientOverride) {
    return {
      diagnosis: params.fallbackDiagnosis,
      engine: "deterministic-fallback",
      modelUsed: null,
      fallbackReason: "GEMINI_API_KEY is not configured on the server.",
    };
  }

  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const effectiveTimeoutMs = params.timeoutMs ?? GEMINI_TIMEOUT_MS;

  const promptPayload = {
    userContext: {
      operator: params.request.operator || "Unspecified",
      district: params.request.district || "Unspecified",
      area: params.request.area || "Unspecified",
      networkGeneration: params.request.networkType,
      environment: params.request.environment,
      issueCategory: params.request.issueCategory || "Unspecified",
      symptomsDescription: params.request.symptomsText,
    },
    measuredMetrics: params.request.measurements ?? null,
    deterministicRuleFindings: params.findings,
    matchingCommunityReportsSample: params.nearbyReports.slice(0, 5).map((r) => ({
      operator: r.operator,
      district: r.district,
      area: r.area,
      networkType: r.networkType,
      issueCategory: r.issueCategory,
      environment: r.environment,
      createdAt: r.createdAt,
    })),
  };

  const promptText = `Analyze this mobile network troubleshooting case and return a structured JSON diagnosis matching the schema:\n\n${JSON.stringify(
    promptPayload,
    null,
    2
  )}`;

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const ai: GeminiInteractionsClient =
      params.clientOverride ??
      (new GoogleGenAI({ apiKey }) as unknown as GeminiInteractionsClient);

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(
        () => reject(new Error("Gemini API request timed out")),
        effectiveTimeoutMs
      );
    });

    const interaction = await Promise.race([
      ai.interactions.create({
        model,
        system_instruction: SYSTEM_INSTRUCTION,
        input: promptText,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: GEMINI_DIAGNOSIS_JSON_SCHEMA,
        },
      }),
      timeoutPromise,
    ]);

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new Error("Gemini returned an empty response.");
    }

    const cleanedJson = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();
    const parsedJson = JSON.parse(cleanedJson) as unknown;
    const validated = geminiStructuredDiagnosisSchema.safeParse(parsedJson);

    if (!validated.success) {
      throw new Error(
        `Gemini response failed schema validation: ${validated.error.issues[0]?.message ?? "invalid structure"}`
      );
    }

    return {
      diagnosis: validated.data,
      engine: "gemini-ai",
      modelUsed: model,
      fallbackReason: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown Gemini error";
    console.warn("[SignalSense AI] Falling back to deterministic engine:", message);

    return {
      diagnosis: params.fallbackDiagnosis,
      engine: "deterministic-fallback",
      modelUsed: model,
      fallbackReason: sanitizeErrorReason(message),
    };
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}

function sanitizeErrorReason(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("timeout") || lower.includes("timed out")) {
    return "Gemini API request timed out; deterministic analysis returned.";
  }
  if (lower.includes("429") || lower.includes("quota") || lower.includes("rate")) {
    return "Gemini API rate limit or quota reached; deterministic analysis returned.";
  }
  if (lower.includes("api key") || lower.includes("401") || lower.includes("403")) {
    return "Gemini API authentication failed; deterministic analysis returned.";
  }
  return "Gemini API temporarily unavailable; deterministic analysis returned.";
}
