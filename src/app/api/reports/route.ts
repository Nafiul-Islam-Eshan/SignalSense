import { NextRequest, NextResponse } from "next/server";
import { getMeasurementById, getReportById, listReports, saveReport } from "@/lib/db";
import { isValidCoordinatePair, roundApproximateCoordinate } from "@/lib/map/map-utils";
import { checkRateLimit, getClientKey } from "@/lib/rate-limit";
import { reportSubmissionSchema } from "@/lib/schemas";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const id = searchParams.get("id")?.trim();
  const limitParam = Number(searchParams.get("limit") ?? "50");
  const operator = searchParams.get("operator") || undefined;
  const district = searchParams.get("district") || undefined;
  const area = searchParams.get("area") || undefined;
  const networkType = searchParams.get("networkType") || undefined;
  const issueCategory = searchParams.get("issueCategory") || undefined;

  try {
    if (id) {
      const report = await getReportById(id);
      if (!report) {
        return NextResponse.json({ error: "Report not found." }, { status: 404 });
      }
      return NextResponse.json({ report }, { status: 200 });
    }

    const { reports, storageMode } = await listReports({
      operator,
      district,
      area,
      networkType,
      issueCategory,
      limit: Number.isFinite(limitParam) ? limitParam : 50,
    });

    return NextResponse.json({ reports, storageMode }, { status: 200 });
  } catch (err) {
    console.error("[API /reports GET] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load network reports." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const rl = checkRateLimit(getClientKey(request.headers, "report-submit"), 12, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Rate limit reached. Please wait ${rl.retryAfterSeconds}s before submitting another report.`,
      },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const body = (await request.json()) as unknown;
    const parsed = reportSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Validation failed. Please check all required fields.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const submission = { ...parsed.data };
    if (submission.measurementId) {
      const measurement = await getMeasurementById(submission.measurementId);
      if (!measurement) {
        return NextResponse.json(
          { error: "The selected measurement is no longer available. Refresh and select it again." },
          { status: 400 }
        );
      }
      submission.measurementSnapshot = {
        downloadMbps: measurement.downloadMbps,
        uploadMbps: measurement.uploadMbps,
        latencyMs: measurement.latencyMs,
        connectionType: measurement.connectionType ?? null,
      };
    } else {
      submission.measurementSnapshot = null;
    }

    if (isValidCoordinatePair(submission.latitude, submission.longitude)) {
      submission.latitude = roundApproximateCoordinate(submission.latitude);
      submission.longitude = roundApproximateCoordinate(submission.longitude as number);
    } else {
      submission.latitude = null;
      submission.longitude = null;
    }

    const result = await saveReport(submission);
    if (result.duplicate) {
      return NextResponse.json(
        {
          report: result.record,
          duplicate: true,
          storageMode: result.storageMode,
          message:
            "A matching report from this area and category was already recorded recently.",
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      {
        report: result.record,
        duplicate: false,
        storageMode: result.storageMode,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[API /reports POST] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to submit network report." },
      { status: 500 }
    );
  }
}
