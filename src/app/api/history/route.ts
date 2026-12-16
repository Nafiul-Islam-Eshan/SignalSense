import { NextRequest, NextResponse } from "next/server";
import { getHistoryData } from "@/lib/db";

export async function GET(request: NextRequest) {
  const limitParam = Number(request.nextUrl.searchParams.get("limit") ?? "40");
  try {
    const data = await getHistoryData(Number.isFinite(limitParam) ? limitParam : 40);

    return NextResponse.json(
      {
        ...data,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("[API /history GET] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load history." },
      { status: 500 }
    );
  }
}
