import { NextRequest, NextResponse } from "next/server";
import { getReportCounts, listReports } from "@/lib/db";
import { toMapMarker } from "@/lib/map/map-utils";
import type { MapApiResponse, MapReportMarker } from "@/lib/map/map-types";
import { ISSUE_CATEGORIES, NETWORK_GENERATIONS } from "@/lib/schemas";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const operator = searchParams.get("operator")?.trim() || undefined;
  const issueCategoryParam = searchParams.get("issueCategory")?.trim() || undefined;
  const networkTypeParam = searchParams.get("networkType")?.trim() || undefined;
  const limitParam = Number(searchParams.get("limit") ?? "200");

  if (
    issueCategoryParam &&
    !(ISSUE_CATEGORIES as readonly string[]).includes(issueCategoryParam)
  ) {
    return NextResponse.json(
      { error: "Invalid issueCategory filter value." },
      { status: 400 }
    );
  }

  if (
    networkTypeParam &&
    !(NETWORK_GENERATIONS as readonly string[]).includes(networkTypeParam)
  ) {
    return NextResponse.json(
      { error: "Invalid networkType filter value." },
      { status: 400 }
    );
  }

  try {
    const [{ reports, storageMode }, counts] = await Promise.all([
      listReports({
        operator,
        issueCategory: issueCategoryParam,
        networkType: networkTypeParam,
        limit: Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 200,
      }),
      getReportCounts({
        operator,
        issueCategory: issueCategoryParam,
        networkType: networkTypeParam,
      }),
    ]);

    const markers: MapReportMarker[] = [];
    for (const report of reports) {
      const marker = toMapMarker(report);
      if (marker) {
        markers.push(marker);
      }
    }

    const responseBody: MapApiResponse = {
      markers,
      totalMatchedReports: counts.totalMatchedReports,
      mappedCount: counts.mappedCount,
      unmappedCount: counts.unmappedCount,
      storageMode,
    };

    return NextResponse.json(responseBody, { status: 200 });
  } catch (err) {
    console.error("[API /map GET] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load map data." },
      { status: 500 }
    );
  }
}
