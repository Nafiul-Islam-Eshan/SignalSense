import { NextRequest, NextResponse } from "next/server";
import { getInsightsData } from "@/lib/db";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const operator = searchParams.get("operator") || undefined;
  const networkType = searchParams.get("networkType") || undefined;
  const issueCategory = searchParams.get("issueCategory") || undefined;

  try {
    const insights = await getInsightsData({
      operator,
      networkType,
      issueCategory,
    });

    return NextResponse.json(
      {
        ...insights,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("[API /insights GET] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load insights." },
      { status: 500 }
    );
  }
}
