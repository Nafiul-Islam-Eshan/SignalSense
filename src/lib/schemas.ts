import { z } from "zod";

export const NETWORK_GENERATIONS = ["2G", "3G", "4G", "5G", "Unknown"] as const;

export const ISSUE_CATEGORIES = [
  "Slow Mobile Data",
  "High Latency / Gaming Lag",
  "Frequent Disconnections",
  "No Signal / Weak Reception",
  "Voice Call Drop / Poor Call Quality",
  "4G/5G Switching Instability",
  "Upload Bottleneck",
  "Other",
] as const;

export const ENVIRONMENTS = ["Indoor", "Outdoor", "Both / Moving"] as const;

export const PRESET_OPERATORS = [
  "Grameenphone",
  "Robi",
  "Banglalink",
  "Teletalk",
  "Airtel",
  "Other",
] as const;

export const measurementPayloadSchema = z.object({
  downloadMbps: z.number().min(0).max(10000),
  uploadMbps: z.number().min(0).max(10000),
  latencyMs: z.number().min(0).max(60000),
  jitterMs: z.number().min(0).max(60000).nullable().optional(),
  connectionType: z.string().trim().max(80).nullable().optional(),
  effectiveType: z.string().trim().max(40).nullable().optional(),
  downlinkHintMbps: z.number().min(0).max(10000).nullable().optional(),
  rttHintMs: z.number().min(0).max(60000).nullable().optional(),
  measurementMethod: z.literal("browser-http-probe").default("browser-http-probe"),
  sampleCount: z.number().int().min(1).max(20).default(3),
  status: z.enum(["completed", "partial"]).default("completed"),
  notes: z.string().trim().max(300).nullable().optional(),
});

export type MeasurementPayload = z.infer<typeof measurementPayloadSchema>;

export interface NetworkMeasurementRecord extends MeasurementPayload {
  id: string;
  createdAt: string;
}

export const reportSubmissionSchema = z.object({
  operator: z
    .string()
    .trim()
    .min(2, "Please select or enter a mobile operator.")
    .max(60, "Operator name must be 60 characters or fewer."),
  district: z
    .string()
    .trim()
    .min(2, "Please enter a district or city.")
    .max(80, "District must be 80 characters or fewer."),
  area: z
    .string()
    .trim()
    .min(2, "Please enter an approximate neighborhood or area.")
    .max(100, "Area must be 100 characters or fewer."),
  networkType: z.enum(NETWORK_GENERATIONS),
  issueCategory: z.enum(ISSUE_CATEGORIES),
  environment: z.enum(ENVIRONMENTS),
  description: z
    .string()
    .trim()
    .min(10, "Please describe the problem in at least 10 characters.")
    .max(1000, "Description must be 1000 characters or fewer."),
  measurementId: z.string().trim().max(64).nullable().optional(),
  measurementSnapshot: z
    .object({
      downloadMbps: z.number().min(0).max(10000),
      uploadMbps: z.number().min(0).max(10000),
      latencyMs: z.number().min(0).max(60000),
      connectionType: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  latitude: z.number().finite().min(-90).max(90).nullable().optional(),
  longitude: z.number().finite().min(-180).max(180).nullable().optional(),
}).refine(
  (data) => {
    const hasLat = typeof data.latitude === "number";
    const hasLng = typeof data.longitude === "number";
    return hasLat === hasLng;
  },
  {
    message: "Provide both latitude and longitude together, or omit both.",
    path: ["latitude"],
  }
);

export type ReportSubmission = z.infer<typeof reportSubmissionSchema>;

export interface NetworkReportRecord extends ReportSubmission {
  id: string;
  createdAt: string;
}

export const diagnosisRequestSchema = z.object({
  operator: z.string().trim().max(60).optional(),
  district: z.string().trim().max(80).optional(),
  area: z.string().trim().max(100).optional(),
  networkType: z.enum(NETWORK_GENERATIONS).default("Unknown"),
  environment: z.enum(ENVIRONMENTS).default("Indoor"),
  issueCategory: z.enum(ISSUE_CATEGORIES).optional(),
  symptomsText: z
    .string()
    .trim()
    .min(5, "Please provide symptoms or select a measurement/report to analyze.")
    .max(1500),
  measurementId: z.string().trim().max(64).nullable().optional(),
  reportId: z.string().trim().max(64).nullable().optional(),
  measurements: z
    .object({
      downloadMbps: z.number().min(0).max(10000).nullable().optional(),
      uploadMbps: z.number().min(0).max(10000).nullable().optional(),
      latencyMs: z.number().min(0).max(60000).nullable().optional(),
      jitterMs: z.number().min(0).max(60000).nullable().optional(),
      connectionType: z.string().trim().max(80).nullable().optional(),
    })
    .optional(),
});

export type DiagnosisRequest = z.infer<typeof diagnosisRequestSchema>;

export const diagnosisCauseSchema = z.object({
  title: z.string().min(3).max(120),
  explanation: z.string().min(10).max(500),
  likelihood: z.enum(["Low", "Moderate", "High"]),
  supportingEvidence: z.array(z.string().min(3).max(240)).min(1).max(6),
});

export const diagnosisStepSchema = z.object({
  step: z.string().min(4).max(160),
  reason: z.string().min(6).max(320),
  priority: z.enum(["Immediate", "Diagnostic", "Escalation"]),
});

export const geminiStructuredDiagnosisSchema = z.object({
  problemSummary: z.string().min(10).max(500),
  observedSymptoms: z.array(z.string().min(3).max(240)).min(1).max(8),
  possibleCauses: z.array(diagnosisCauseSchema).min(1).max(5),
  evidenceSummary: z.array(z.string().min(3).max(260)).min(1).max(8),
  confidenceLevel: z.enum(["Low", "Medium", "High"]),
  confidenceRationale: z.string().min(10).max(400),
  recommendedSteps: z.array(diagnosisStepSchema).min(2).max(7),
  additionalChecks: z.array(z.string().min(3).max(240)).min(1).max(6),
  limitationsAndUncertainty: z.array(z.string().min(5).max(320)).min(2).max(6),
});

export type GeminiStructuredDiagnosis = z.infer<typeof geminiStructuredDiagnosisSchema>;

export interface RuleEngineFindings {
  severityScore: number; // 0-100
  healthRating: "Good" | "Fair" | "Degraded" | "Critical";
  flags: string[];
  matchedCommunityCount: number;
  communityContextNote: string;
}

export interface DiagnosisRecord extends GeminiStructuredDiagnosis {
  id: string;
  createdAt: string;
  engine: "gemini-ai" | "deterministic-fallback";
  modelUsed: string | null;
  fallbackReason?: string | null;
  ruleFindings: RuleEngineFindings;
  inputSummary: {
    operator: string | null;
    district: string | null;
    area: string | null;
    networkType: string;
    environment: string;
    issueCategory: string | null;
    measurementId: string | null;
    reportId: string | null;
    measurements?: {
      downloadMbps?: number | null;
      uploadMbps?: number | null;
      latencyMs?: number | null;
      jitterMs?: number | null;
      connectionType?: string | null;
    };
  };
}

export const GEMINI_DIAGNOSIS_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    problemSummary: {
      type: "string",
      description: "Concise, non-speculative summary of the user's observed mobile network problem.",
    },
    observedSymptoms: {
      type: "array",
      items: { type: "string" },
      description: "Specific symptoms observed from measured metrics and user-reported details.",
    },
    possibleCauses: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          explanation: { type: "string" },
          likelihood: { type: "string", enum: ["Low", "Moderate", "High"] },
          supportingEvidence: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: ["title", "explanation", "likelihood", "supportingEvidence"],
      },
    },
    evidenceSummary: {
      type: "array",
      items: { type: "string" },
      description: "Explicitly separate measured evidence from user reports and community context.",
    },
    confidenceLevel: {
      type: "string",
      enum: ["Low", "Medium", "High"],
    },
    confidenceRationale: {
      type: "string",
      description: "Why this confidence level applies based on available data completeness.",
    },
    recommendedSteps: {
      type: "array",
      items: {
        type: "object",
        properties: {
          step: { type: "string" },
          reason: { type: "string" },
          priority: { type: "string", enum: ["Immediate", "Diagnostic", "Escalation"] },
        },
        required: ["step", "reason", "priority"],
      },
    },
    additionalChecks: {
      type: "array",
      items: { type: "string" },
    },
    limitationsAndUncertainty: {
      type: "array",
      items: { type: "string" },
      description: "Clear statements about what cannot be confirmed (no tower telemetry, app-level only, etc.).",
    },
  },
  required: [
    "problemSummary",
    "observedSymptoms",
    "possibleCauses",
    "evidenceSummary",
    "confidenceLevel",
    "confidenceRationale",
    "recommendedSteps",
    "additionalChecks",
    "limitationsAndUncertainty",
  ],
};
