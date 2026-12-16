import { NextRequest, NextResponse } from "next/server";
import { saveMeasurement } from "@/lib/db";
import { checkRateLimit, getClientKey } from "@/lib/rate-limit";
import { measurementPayloadSchema } from "@/lib/schemas";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

/**
 * Generates an incompressible-looking byte chunk deterministically without
 * requiring large static assets or slow crypto RNG on every request.
 */
function generateProbeBuffer(sizeBytes: number): Uint8Array {
  const buf = new Uint8Array(sizeBytes);
  let state = 0x9e3779b9;
  for (let i = 0; i < sizeBytes; i++) {
    state = (state * 1664525 + 1013904223) >>> 0;
    buf[i] = (state >>> 16) & 0xff;
  }
  return buf;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode") ?? "ping";

  const rl = checkRateLimit(getClientKey(request.headers, "network-probe"), 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many network probes. Please wait a moment and try again." },
      {
        status: 429,
        headers: { ...NO_STORE_HEADERS, "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  if (mode === "ping") {
    return NextResponse.json(
      { ok: true, serverTimestamp: Date.now() },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  if (mode === "download") {
    const requestedKb = Number(searchParams.get("sizeKb") ?? "512");
    const sizeKb = Number.isFinite(requestedKb)
      ? Math.min(Math.max(Math.round(requestedKb), 64), 4096)
      : 512;
    const sizeBytes = sizeKb * 1024;
    const payload = generateProbeBuffer(sizeBytes);

    return new NextResponse(Buffer.from(payload), {
      status: 200,
      headers: {
        ...NO_STORE_HEADERS,
        "Content-Type": "application/octet-stream",
        "Content-Length": String(sizeBytes),
        "Content-Encoding": "identity",
      },
    });
  }

  return NextResponse.json(
    { error: "Unsupported GET mode. Use mode=ping or mode=download." },
    { status: 400, headers: NO_STORE_HEADERS }
  );
}

export async function POST(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode");

  // Upload throughput probe
  if (mode === "upload") {
    const rl = checkRateLimit(getClientKey(request.headers, "network-probe"), 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many network probes. Please wait a moment and try again." },
        {
          status: 429,
          headers: { ...NO_STORE_HEADERS, "Retry-After": String(rl.retryAfterSeconds) },
        }
      );
    }

    const started = performance.now();
    try {
      const buf = await request.arrayBuffer();
      const maxUploadBytes = 8 * 1024 * 1024;
      if (buf.byteLength > maxUploadBytes) {
        return NextResponse.json(
          { error: "Upload probe payload exceeds 8 MB limit." },
          { status: 413, headers: NO_STORE_HEADERS }
        );
      }

      return NextResponse.json(
        {
          ok: true,
          receivedBytes: buf.byteLength,
          serverProcessMs: Math.round((performance.now() - started) * 100) / 100,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    } catch {
      return NextResponse.json(
        { error: "Failed to read upload probe payload." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
  }

  // Persist a completed browser measurement
  const rl = checkRateLimit(getClientKey(request.headers, "measurement-save"), 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many measurement saves. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const body = (await request.json()) as unknown;
    const parsed = measurementPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid measurement payload.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { record, storageMode } = await saveMeasurement(parsed.data);
    return NextResponse.json(
      { measurement: record, storageMode },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("[API /network/test] Save error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to save network measurement.",
      },
      { status: 500 }
    );
  }
}
