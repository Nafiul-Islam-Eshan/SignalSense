import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  getMeasurementById,
  getReportById,
  listReports,
  saveDiagnosis,
} from "@/lib/db";
import { generateTroubleshootDiagnosis } from "@/lib/gemini";
import { checkRateLimit, getClientKey } from "@/lib/rate-limit";
import { runDeterministicAnalysis } from "@/lib/rule-engine";
import { diagnosisRequestSchema, type DiagnosisRecord } from "@/lib/schemas";

export async function POST(request: NextRequest) {
  const rl = checkRateLimit(getClientKey(request.headers, "ai-diagnosis"), 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Diagnosis rate limit reached. Please wait ${rl.retryAfterSeconds}s and try again.`,
      },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const body = (await request.json()) as unknown;
    const parsed = diagnosisRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid diagnosis request.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const input = { ...parsed.data };

    // Enrich from stored measurement/report if IDs are referenced
    if (input.measurementId) {
      const m = await getMeasurementById(input.measurementId);
      if (!m) {
        return NextResponse.json(
          { error: "The selected measurement could not be found. Refresh and select it again." },
          { status: 400 }
        );
      }
      input.measurements = {
        downloadMbps: m.downloadMbps,
        uploadMbps: m.uploadMbps,
        latencyMs: m.latencyMs,
        jitterMs: m.jitterMs ?? null,
        connectionType: m.connectionType ?? m.effectiveType ?? null,
      };
    }

    if (input.reportId) {
      const r = await getReportById(input.reportId);
      if (r) {
        input.operator = input.operator || r.operator;
        input.district = input.district || r.district;
        input.area = input.area || r.area;
        input.networkType = input.networkType === "Unknown" ? r.networkType : input.networkType;
        input.environment = r.environment;
        input.issueCategory = input.issueCategory || r.issueCategory;
        if (!input.measurements && r.measurementSnapshot) {
          input.measurements = {
            downloadMbps: r.measurementSnapshot.downloadMbps,
            uploadMbps: r.measurementSnapshot.uploadMbps,
            latencyMs: r.measurementSnapshot.latencyMs,
            connectionType: r.measurementSnapshot.connectionType ?? null,
          };
        }
      }
    }

    // Fetch matching community reports (never fail diagnosis if query returns empty)
    const { reports: nearbyReports } = await listReports({
      operator: input.operator || undefined,
      district: input.district || undefined,
      limit: 25,
    }).catch(() => ({ reports: [] }));

    // 1. Deterministic rule engine (always runs first)
    const { findings, fallbackDiagnosis } = runDeterministicAnalysis(input, nearbyReports);

    // 2. Gemini contextual explanation with Zod validation + automatic fallback
    const aiResult = await generateTroubleshootDiagnosis({
      request: input,
      findings,
      fallbackDiagnosis,
      nearbyReports,
    });

    const record: DiagnosisRecord = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      ...aiResult.diagnosis,
      engine: aiResult.engine,
      modelUsed: aiResult.modelUsed,
      fallbackReason: aiResult.fallbackReason,
      ruleFindings: findings,
      inputSummary: {
        operator: input.operator || null,
        district: input.district || null,
        area: input.area || null,
        networkType: input.networkType,
        environment: input.environment,
        issueCategory: input.issueCategory || null,
        measurementId: input.measurementId || null,
        reportId: input.reportId || null,
        measurements: input.measurements,
      },
    };

    const { storageMode } = await saveDiagnosis(record);

    return NextResponse.json(
      { diagnosis: record, storageMode },
      { status: 201 }
    );
  } catch (err) {
    console.error("[API /diagnosis POST] Error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to run network troubleshooting diagnosis.",
      },
      { status: 500 }
    );
  }
}
