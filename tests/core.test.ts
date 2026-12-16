import assert from "node:assert/strict";
import test from "node:test";
import { buildReportFingerprint, getStorageStatus, saveReport } from "../src/lib/db.ts";
import { generateTroubleshootDiagnosis } from "../src/lib/gemini.ts";
import { checkRateLimit } from "../src/lib/rate-limit.ts";
import {
  clusterMapMarkers,
  isValidCoordinatePair,
  roundApproximateCoordinate,
  toMapMarker,
} from "../src/lib/map/map-utils.ts";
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

test("generateTroubleshootDiagnosis validates structured JSON output and handles invalid/timeout/rate-limit responses", async () => {
  const req = diagnosisRequestSchema.parse({
    operator: "Robi",
    networkType: "4G",
    environment: "Indoor",
    symptomsText: "Slow throughput indoors during evening peak.",
    measurements: { downloadMbps: 2.1, uploadMbps: 0.7, latencyMs: 195 },
  });
  const { findings, fallbackDiagnosis } = runDeterministicAnalysis(req, []);

  // 1. Valid structured JSON (even wrapped in markdown fences)
  const validRes = await generateTroubleshootDiagnosis({
    request: req,
    findings,
    fallbackDiagnosis,
    nearbyReports: [],
    clientOverride: {
      interactions: {
        create: async () => ({
          output_text: "```json\n" + JSON.stringify(fallbackDiagnosis) + "\n```",
        }),
      },
    },
  });
  assert.equal(validRes.engine, "gemini-ai");
  assert.equal(validRes.fallbackReason, null);
  assert.equal(geminiStructuredDiagnosisSchema.safeParse(validRes.diagnosis).success, true);

  // 2. Malformed JSON falls back cleanly
  const badJsonRes = await generateTroubleshootDiagnosis({
    request: req,
    findings,
    fallbackDiagnosis,
    nearbyReports: [],
    clientOverride: {
      interactions: { create: async () => ({ output_text: "{not-json" }) },
    },
  });
  assert.equal(badJsonRes.engine, "deterministic-fallback");
  assert.ok(badJsonRes.fallbackReason?.includes("unavailable"));

  // 3. Schema-invalid JSON rejected by Zod and falls back
  const invalidSchemaRes = await generateTroubleshootDiagnosis({
    request: req,
    findings,
    fallbackDiagnosis,
    nearbyReports: [],
    clientOverride: {
      interactions: { create: async () => ({ output_text: JSON.stringify({ problemSummary: "short" }) }) },
    },
  });
  assert.equal(invalidSchemaRes.engine, "deterministic-fallback");

  // 4. Timeout triggers deterministic fallback
  const timeoutRes = await generateTroubleshootDiagnosis({
    request: req,
    findings,
    fallbackDiagnosis,
    nearbyReports: [],
    timeoutMs: 20,
    clientOverride: {
      interactions: {
        create: () => new Promise((resolve) => setTimeout(() => resolve({ output_text: "{}" }), 200)),
      },
    },
  });
  assert.equal(timeoutRes.engine, "deterministic-fallback");
  assert.ok(timeoutRes.fallbackReason?.toLowerCase().includes("timed out"));

  // 5. Rate limit (429) sanitized cleanly
  const rateLimitRes = await generateTroubleshootDiagnosis({
    request: req,
    findings,
    fallbackDiagnosis,
    nearbyReports: [],
    clientOverride: {
      interactions: {
        create: async () => {
          throw new Error("429 RESOURCE_EXHAUSTED quota exceeded");
        },
      },
    },
  });
  assert.equal(rateLimitRes.engine, "deterministic-fallback");
  assert.ok(rateLimitRes.fallbackReason?.toLowerCase().includes("rate limit"));
});

test("rate limiter enforces threshold and database fails cleanly when unconfigured with fallback disabled", async () => {
  const key = `test-rl-${Date.now()}`;
  assert.equal(checkRateLimit(key, 2, 60_000).allowed, true);
  assert.equal(checkRateLimit(key, 2, 60_000).allowed, true);
  const blocked = checkRateLimit(key, 2, 60_000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);

  const prevMongo = process.env.MONGODB_URI;
  const prevFallback = process.env.ALLOW_LOCAL_STORAGE_FALLBACK;
  delete process.env.MONGODB_URI;
  process.env.ALLOW_LOCAL_STORAGE_FALLBACK = "false";
  try {
    assert.equal(getStorageStatus().mode, "unconfigured");
    await assert.rejects(
      () =>
        saveReport({
          operator: "Grameenphone",
          district: "Dhaka",
          area: "Gulshan",
          networkType: "4G",
          issueCategory: "Slow Mobile Data",
          environment: "Indoor",
          description: "Testing unconfigured DB error handling cleanly.",
        }),
      /Database is not configured/
    );
  } finally {
    if (prevMongo !== undefined) process.env.MONGODB_URI = prevMongo;
    if (prevFallback !== undefined) process.env.ALLOW_LOCAL_STORAGE_FALLBACK = prevFallback;
    else delete process.env.ALLOW_LOCAL_STORAGE_FALLBACK;
  }
});

test("reportSubmissionSchema preserves backward compatibility and rejects partial or out-of-range coordinates", () => {
  const withoutCoords = reportSubmissionSchema.safeParse({
    operator: "Grameenphone",
    district: "Dhaka",
    area: "Dhanmondi",
    networkType: "4G",
    issueCategory: "Slow Mobile Data",
    environment: "Indoor",
    description: "Legacy report submission without coordinates must remain valid.",
  });
  assert.equal(withoutCoords.success, true);

  const partialCoords = reportSubmissionSchema.safeParse({
    operator: "Robi",
    district: "Dhaka",
    area: "Banani",
    networkType: "4G",
    issueCategory: "High Latency / Gaming Lag",
    environment: "Indoor",
    description: "Submitting latitude without longitude should fail validation.",
    latitude: 23.79,
  });
  assert.equal(partialCoords.success, false);

  const outOfRange = reportSubmissionSchema.safeParse({
    operator: "Robi",
    district: "Dhaka",
    area: "Banani",
    networkType: "4G",
    issueCategory: "High Latency / Gaming Lag",
    environment: "Indoor",
    description: "Out of range latitude should fail validation cleanly.",
    latitude: 120,
    longitude: 90.4,
  });
  assert.equal(outOfRange.success, false);
});

test("map utilities validate coordinates, round for privacy, exclude missing/invalid pins, and cluster markers", () => {
  assert.equal(isValidCoordinatePair(23.7465, 90.376), true);
  assert.equal(isValidCoordinatePair(0, 0), false);
  assert.equal(isValidCoordinatePair(95, 90), false);
  assert.equal(isValidCoordinatePair(NaN, 90), false);
  assert.equal(isValidCoordinatePair(undefined, undefined), false);

  assert.equal(roundApproximateCoordinate(23.746512), 23.75);
  assert.equal(roundApproximateCoordinate(90.372198), 90.37);

  const missingCoordsMarker = toMapMarker({
    id: "r-old",
    operator: "Banglalink",
    district: "Dhaka",
    area: "Mirpur",
    networkType: "4G",
    issueCategory: "Slow Mobile Data",
    environment: "Indoor",
    description: "Old report without coordinates.",
    createdAt: new Date().toISOString(),
  });
  assert.equal(missingCoordsMarker, null);

  const validMarker1 = toMapMarker({
    id: "r-1",
    operator: "Robi",
    district: "Dhaka",
    area: "Dhanmondi",
    networkType: "4G",
    issueCategory: "High Latency / Gaming Lag",
    environment: "Indoor",
    description: "High latency spikes in evening.",
    createdAt: new Date().toISOString(),
    latitude: 23.7465,
    longitude: 90.376,
  });
  assert.ok(validMarker1);
  assert.equal(validMarker1.latitude, 23.75);
  assert.equal(validMarker1.longitude, 90.38);
  assert.equal(validMarker1.coordinatePrecision, "approximate");

  const validMarker2 = toMapMarker({
    id: "r-2",
    operator: "Teletalk",
    district: "Dhaka",
    area: "Kalabagan",
    networkType: "3G",
    issueCategory: "No Signal / Weak Reception",
    environment: "Indoor",
    description: "Weak indoor signal on 3G.",
    createdAt: new Date().toISOString(),
    latitude: 23.749,
    longitude: 90.379,
  });
  assert.ok(validMarker2);

  const clusters = clusterMapMarkers([validMarker1, validMarker2], 9);
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0]?.isCluster, true);
  assert.equal(clusters[0]?.count, 2);
});
