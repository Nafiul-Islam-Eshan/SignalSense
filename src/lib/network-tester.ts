import type { MeasurementPayload } from "./schemas";

export type TestPhase =
  | "idle"
  | "latency"
  | "download"
  | "upload"
  | "saving"
  | "complete"
  | "error";

export interface LiveTestProgress {
  phase: TestPhase;
  percent: number;
  message: string;
  latencyMs?: number;
  jitterMs?: number;
  downloadMbps?: number;
  uploadMbps?: number;
}

export interface BrowserConnectionSnapshot {
  supported: boolean;
  connectionType: string | null;
  effectiveType: string | null;
  downlinkHintMbps: number | null;
  rttHintMs: number | null;
  saveData: boolean | null;
}

interface NetworkInformationLike {
  type?: string;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
}

export function getBrowserConnectionInfo(): BrowserConnectionSnapshot {
  if (typeof navigator === "undefined") {
    return {
      supported: false,
      connectionType: null,
      effectiveType: null,
      downlinkHintMbps: null,
      rttHintMs: null,
      saveData: null,
    };
  }

  const nav = navigator as Navigator & {
    connection?: NetworkInformationLike;
    mozConnection?: NetworkInformationLike;
    webkitConnection?: NetworkInformationLike;
  };
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;

  if (!conn) {
    return {
      supported: false,
      connectionType: "Unavailable (API unsupported)",
      effectiveType: null,
      downlinkHintMbps: null,
      rttHintMs: null,
      saveData: null,
    };
  }

  const label = [conn.type, conn.effectiveType].filter(Boolean).join(" / ") || "Supported";
  return {
    supported: true,
    connectionType: label,
    effectiveType: conn.effectiveType ?? null,
    downlinkHintMbps: typeof conn.downlink === "number" ? conn.downlink : null,
    rttHintMs: typeof conn.rtt === "number" ? conn.rtt : null,
    saveData: typeof conn.saveData === "boolean" ? conn.saveData : null,
  };
}

async function fetchWithTimeout<T>(
  url: string,
  options: RequestInit,
  timeoutMs: number,
  consumeResponse: (response: Response) => Promise<T>,
  externalSignal?: AbortSignal
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("Request timed out")), timeoutMs);

  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      throw new Error("Test cancelled");
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      cache: "no-store",
    });
    return await consumeResponse(response);
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(externalSignal?.aborted ? "Test cancelled" : "Request timed out");
    }
    throw error;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

export async function runSmartNetworkTest(
  onProgress: (progress: LiveTestProgress) => void,
  signal?: AbortSignal
): Promise<MeasurementPayload> {
  const conn = getBrowserConnectionInfo();

  // 1. Latency & Jitter Phase (5 HTTP RTT probes)
  onProgress({
    phase: "latency",
    percent: 10,
    message: "Measuring HTTP round-trip latency (5 probes)...",
  });

  const pingSamples: number[] = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    const rtt = await fetchWithTimeout(
      `/api/network/test?mode=ping&n=${i}&t=${Date.now()}`,
      { method: "GET" },
      8000,
      async (res) => {
        if (!res.ok) {
          throw new Error(`Latency probe failed with HTTP ${res.status}`);
        }
        await res.text();
        return performance.now() - start;
      },
      signal
    );
    // Skip probe 0 if multiple succeed, to reduce first-connection TCP/TLS cold-start skew
    if (i > 0 || pingSamples.length === 0) {
      pingSamples.push(rtt);
    }
    const avgLat = pingSamples.reduce((a, b) => a + b, 0) / pingSamples.length;
    onProgress({
      phase: "latency",
      percent: 10 + Math.round(((i + 1) / 5) * 20),
      message: `Latency probe ${i + 1}/5: ${Math.round(rtt)} ms`,
      latencyMs: Math.round(avgLat),
    });
  }

  const effectivePings = pingSamples.length > 1 ? pingSamples.slice(1) : pingSamples;
  const avgLatencyMs =
    Math.round(
      (effectivePings.reduce((a, b) => a + b, 0) / effectivePings.length) * 10
    ) / 10;

  let jitterMs = 0;
  if (effectivePings.length > 1) {
    let deltas = 0;
    for (let i = 1; i < effectivePings.length; i++) {
      deltas += Math.abs(effectivePings[i] - effectivePings[i - 1]);
    }
    jitterMs = Math.round((deltas / (effectivePings.length - 1)) * 10) / 10;
  }

  // 2. Download Throughput Phase (progressive payload sizes)
  onProgress({
    phase: "download",
    percent: 35,
    message: "Measuring application-level download throughput...",
    latencyMs: avgLatencyMs,
    jitterMs,
  });

  const downloadSizesKb = avgLatencyMs > 300 ? [128, 256, 512] : [256, 768, 1536];
  const dlRatesMbps: number[] = [];

  for (let i = 0; i < downloadSizesKb.length; i++) {
    const sizeKb = downloadSizesKb[i];
    const start = performance.now();
    const { byteLength, elapsedSec } = await fetchWithTimeout(
      `/api/network/test?mode=download&sizeKb=${sizeKb}&t=${Date.now()}`,
      { method: "GET" },
      15000,
      async (res) => {
        if (!res.ok) {
          throw new Error(`Download probe failed with HTTP ${res.status}`);
        }
        const buffer = await res.arrayBuffer();
        if (buffer.byteLength !== sizeKb * 1024) {
          throw new Error("Download probe returned an incomplete payload.");
        }
        return {
          byteLength: buffer.byteLength,
          elapsedSec: Math.max((performance.now() - start) / 1000, 0.005),
        };
      },
      signal
    );
    const mbps = (byteLength * 8) / elapsedSec / 1_000_000;
    dlRatesMbps.push(mbps);

    const runningAvg = dlRatesMbps.reduce((a, b) => a + b, 0) / dlRatesMbps.length;
    onProgress({
      phase: "download",
      percent: 35 + Math.round(((i + 1) / downloadSizesKb.length) * 30),
      message: `Download pass ${i + 1}/${downloadSizesKb.length} (${sizeKb} KB): ${mbps.toFixed(1)} Mbps`,
      latencyMs: avgLatencyMs,
      jitterMs,
      downloadMbps: Math.round(runningAvg * 100) / 100,
    });
  }

  // Use weighted average favoring larger payloads (less header/RTT overhead)
  const downloadMbps =
    Math.round(
      (dlRatesMbps.length >= 2
        ? dlRatesMbps.slice(1).reduce((a, b) => a + b, 0) / (dlRatesMbps.length - 1)
        : dlRatesMbps[0]) * 100
    ) / 100;

  // 3. Upload Throughput Phase (adaptive payload sizes)
  onProgress({
    phase: "upload",
    percent: 70,
    message: "Measuring application-level upload throughput...",
    latencyMs: avgLatencyMs,
    jitterMs,
    downloadMbps,
  });

  const uploadSizesKb = downloadMbps < 3 ? [128, 256] : [256, 512, 1024];
  const ulRatesMbps: number[] = [];

  for (let i = 0; i < uploadSizesKb.length; i++) {
    const sizeBytes = uploadSizesKb[i] * 1024;
    const payload = new Uint8Array(sizeBytes);
    for (let j = 0; j < sizeBytes; j += 64) {
      payload[j] = (j * 31) & 0xff;
    }

    const start = performance.now();
    const { elapsedSec } = await fetchWithTimeout(
      `/api/network/test?mode=upload&t=${Date.now()}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: payload,
      },
      15000,
      async (res) => {
        if (!res.ok) {
          throw new Error(`Upload probe failed with HTTP ${res.status}`);
        }
        const result = (await res.json()) as { receivedBytes?: unknown };
        if (result.receivedBytes !== sizeBytes) {
          throw new Error("Upload probe did not receive the complete payload.");
        }
        return {
          elapsedSec: Math.max((performance.now() - start) / 1000, 0.005),
        };
      },
      signal
    );
    const mbps = (sizeBytes * 8) / elapsedSec / 1_000_000;
    ulRatesMbps.push(mbps);

    const runningAvg = ulRatesMbps.reduce((a, b) => a + b, 0) / ulRatesMbps.length;
    onProgress({
      phase: "upload",
      percent: 70 + Math.round(((i + 1) / uploadSizesKb.length) * 25),
      message: `Upload pass ${i + 1}/${uploadSizesKb.length} (${uploadSizesKb[i]} KB): ${mbps.toFixed(1)} Mbps`,
      latencyMs: avgLatencyMs,
      jitterMs,
      downloadMbps,
      uploadMbps: Math.round(runningAvg * 100) / 100,
    });
  }

  const uploadMbps =
    Math.round(
      (ulRatesMbps.length >= 2
        ? ulRatesMbps.slice(1).reduce((a, b) => a + b, 0) / (ulRatesMbps.length - 1)
        : ulRatesMbps[0]) * 100
    ) / 100;

  return {
    downloadMbps,
    uploadMbps,
    latencyMs: avgLatencyMs,
    jitterMs,
    connectionType: conn.connectionType,
    effectiveType: conn.effectiveType,
    downlinkHintMbps: conn.downlinkHintMbps,
    rttHintMs: conn.rttHintMs,
    measurementMethod: "browser-http-probe",
    sampleCount: downloadSizesKb.length + uploadSizesKb.length,
    status: "completed",
    notes: conn.supported
      ? "Browser HTTP probe + Network Information API hints."
      : "Browser HTTP probe (Network Information API not supported in this browser).",
  };
}

export const LATEST_MEASUREMENT_STORAGE_KEY = "signalsense:latestMeasurement";
