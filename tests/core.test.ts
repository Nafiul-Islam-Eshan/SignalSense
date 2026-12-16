import assert from "node:assert/strict";
import test from "node:test";
import { buildReportFingerprint } from "../src/lib/db.ts";
import { generateTroubleshootDiagnosis } from "../src/lib/gemini.ts";
import { runDeterministicAnalysis } from "../src/lib/rule-engine.ts";
import {
  diagnosisRequestSchema,
  geminiStructuredDiagnosisSchema,
  measurementPayloadSchema,
  reportSubmissionSchema,
} from "../src/lib/schemas.ts";

test("measurementPayloadSchema validates genuine browser telemetry", () => {
  const valid = measurementPayloadSchema.safeParse({
    downloadMbps: 14.5,
    uploadMbps: 3.2,
    latencyMs: 68,
    jitterMs: 12,
    connectionType: "cellular / 4g",
    measurementMethod: "browser-http-probe",
    sampleCount: 6,
    status: "completed",
  });
  assert.equal(valid.success, true);

  const invalid = measurementPayloadSchema.safeParse({
    downloadMbps: -5,
    uploadMbps: 2,
    latencyMs: 50,
  });
  assert.equal(invalid.success, false);
});

test("reportSubmissionSchema rejects short descriptions and creates stable fingerprints", () => {
  const shortDesc = reportSubmissionSchema.safeParse({
    operator: "Grameenphone",
    district: "Dhaka",
    area: "Dhanmondi",
    networkType: "4G",
    issueCategory: "Slow Mobile Data",
    environment: "Indoor",
    description: "Too slow",
  });
  assert.equal(shortDesc.success, false);

  const payload = {
    operator: "Grameenphone",
    district: "Dhaka",
    area: "Dhanmondi",
    networkType: "4G" as const,
    issueCategory: "Slow Mobile Data" as const,
    environment: "Indoor" as const,
    description: "Download speed drops below 1 Mbps indoors every evening.",
  };
  const fp1 = buildReportFingerprint(payload);
  const fp2 = buildReportFingerprint({
    ...payload,
    area: "  dhanmondi ",
    description: "Download speed drops below 1 Mbps indoors every   evening.",
  });
  assert.equal(fp1, fp2);
});

test("deterministic rule engine produces valid structured fallback diagnosis", () => {
  const req = diagnosisRequestSchema.parse({
    operator: "Robi",
    district: "Dhaka",
    area: "Mirpur",
    networkType: "3G",
    environment: "Indoor",
    issueCategory: "Slow Mobile Data",
    symptomsText: "Pages fail to load indoors and phone falls back to 3G.",
    measurements: {
      downloadMbps: 1.2,
      uploadMbps: 0.4,
      latencyMs: 290,
      jitterMs: 85,
      connectionType: "cellular / 3g",
    },
  });

  const { findings, fallbackDiagnosis } = runDeterministicAnalysis(req, []);
  assert.ok(findings.severityScore >= 70);
  assert.equal(findings.healthRating, "Critical");
  assert.ok(findings.flags.includes("severe-download-bottleneck"));
  assert.ok(findings.flags.includes("legacy-generation-2g-3g"));
  assert.ok(findings.flags.includes("indoor-attenuation-risk"));

  const validated = geminiStructuredDiagnosisSchema.safeParse(fallbackDiagnosis);
  assert.equal(validated.success, true);
});

test("generateTroubleshootDiagnosis falls back cleanly when GEMINI_API_KEY is unset", async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const req = diagnosisRequestSchema.parse({
      operator: "Grameenphone",
      networkType: "4G",
      environment: "Outdoor",
      symptomsText: "High gaming ping spikes over 260ms.",
      measurements: {
        downloadMbps: 18,
        uploadMbps: 4,
        latencyMs: 265,
        jitterMs: 72,
      },
    });
    const { findings, fallbackDiagnosis } = runDeterministicAnalysis(req, []);
    const res = await generateTroubleshootDiagnosis({
      request: req,
      findings,
      fallbackDiagnosis,
      nearbyReports: [],
    });
    assert.equal(res.engine, "deterministic-fallback");
    assert.equal(res.modelUsed, null);
    assert.ok(res.fallbackReason?.includes("GEMINI_API_KEY"));
    assert.equal(geminiStructuredDiagnosisSchema.safeParse(res.diagnosis).success, true);
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});
