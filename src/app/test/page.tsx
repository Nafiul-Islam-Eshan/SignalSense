"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BrainCircuit,
  Clock,
  FileWarning,
  Info,
  Play,
  RotateCcw,
  Square,
  Wifi,
} from "lucide-react";
import { useToast } from "@/components/ToastProvider";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Skeleton,
} from "@/components/ui";
import {
  getBrowserConnectionInfo,
  LATEST_MEASUREMENT_STORAGE_KEY,
  runSmartNetworkTest,
  type BrowserConnectionSnapshot,
  type LiveTestProgress,
} from "@/lib/network-tester";
import type { NetworkMeasurementRecord } from "@/lib/schemas";
import { formatMbps, formatMs, formatRelativeTime } from "@/lib/utils";

export default function SmartNetworkTestPage() {
  const { toast } = useToast();
  const abortRef = useRef<AbortController | null>(null);

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<LiveTestProgress>({
    phase: "idle",
    percent: 0,
    message: "Ready to run an application-level browser network test.",
  });
  const [latestSaved, setLatestSaved] = useState<NetworkMeasurementRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connInfo, setConnInfo] = useState<BrowserConnectionSnapshot | null>(null);
  const [history, setHistory] = useState<NetworkMeasurementRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await fetch("/api/history?limit=15", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setHistory(Array.isArray(data.measurements) ? data.measurements : []);
      }
    } catch {
      // Keep UI resilient if history fetch fails
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setConnInfo(getBrowserConnectionInfo());
    });
    fetch("/api/history?limit=15", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          setHistory(Array.isArray(data.measurements) ? data.measurements : []);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
      abortRef.current?.abort(new Error("Test cancelled"));
    };
  }, []);

  const handleStartTest = async () => {
    setErrorMsg(null);
    setRunning(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const payload = await runSmartNetworkTest((p) => setProgress(p), controller.signal);

      setProgress({
        phase: "saving",
        percent: 96,
        message: "Saving genuine measurement record...",
        latencyMs: payload.latencyMs,
        jitterMs: payload.jitterMs ?? undefined,
        downloadMbps: payload.downloadMbps,
        uploadMbps: payload.uploadMbps,
      });

      const res = await fetch("/api/network/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to save measurement (HTTP ${res.status})`);
      }

      const saved = (await res.json()) as { measurement: NetworkMeasurementRecord };
      setLatestSaved(saved.measurement);
      try {
        sessionStorage.setItem(
          LATEST_MEASUREMENT_STORAGE_KEY,
          JSON.stringify(saved.measurement)
        );
      } catch {
        // Ignore storage quota issues
      }

      setProgress({
        phase: "complete",
        percent: 100,
        message: "Smart Network Test completed and saved.",
        latencyMs: saved.measurement.latencyMs,
        jitterMs: saved.measurement.jitterMs ?? undefined,
        downloadMbps: saved.measurement.downloadMbps,
        uploadMbps: saved.measurement.uploadMbps,
      });

      toast({
        title: "Network measurement saved",
        description: `${formatMbps(saved.measurement.downloadMbps)} down · ${formatMbps(
          saved.measurement.uploadMbps
        )} up · ${formatMs(saved.measurement.latencyMs)} RTT`,
        variant: "success",
      });

      loadHistory();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Measurement failed unexpectedly.";
      if (msg === "Test cancelled") {
        setProgress({
          phase: "idle",
          percent: 0,
          message: "Test cancelled by user.",
        });
        toast({ title: "Network test cancelled", variant: "info" });
      } else {
        setErrorMsg(msg);
        setProgress((prev) => ({
          ...prev,
          phase: "error",
          message: msg,
        }));
        toast({
          title: "Network test failed",
          description: msg,
          variant: "error",
        });
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort(new Error("Test cancelled"));
  };

  const displayDownload =
    progress.phase === "complete" && latestSaved
      ? latestSaved.downloadMbps
      : progress.downloadMbps;
  const displayUpload =
    progress.phase === "complete" && latestSaved
      ? latestSaved.uploadMbps
      : progress.uploadMbps;
  const displayLatency =
    progress.phase === "complete" && latestSaved
      ? latestSaved.latencyMs
      : progress.latencyMs;
  const displayJitter =
    progress.phase === "complete" && latestSaved
      ? latestSaved.jitterMs
      : progress.jitterMs;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Smart Network Test
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Measure real browser-to-server throughput and round-trip latency before
            reporting or diagnosing.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!running ? (
            <Button size="lg" onClick={handleStartTest}>
              {progress.phase === "complete" || progress.phase === "error" ? (
                <>
                  <RotateCcw className="h-4 w-4" />
                  Retest Network
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  Start Network Test
                </>
              )}
            </Button>
          ) : (
            <Button size="lg" variant="danger" onClick={handleCancel}>
              <Square className="h-4 w-4" />
              Stop Test
            </Button>
          )}
        </div>
      </div>

      {/* Transparency Banner */}
      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
        <p className="leading-relaxed">
          <strong>Scope note:</strong> This test sends real uncached HTTP payloads to this
          application server to measure <strong>application-level throughput and RTT</strong>.
          Results reflect your browser, OS, VPN/proxy, and internet path—not official
          carrier radio diagnostics or private tower telemetry.
        </p>
      </div>

      {errorMsg && (
        <ErrorState
          title="Measurement Interrupted"
          message={errorMsg}
          onRetry={handleStartTest}
        />
      )}

      {/* Live Progress Bar & Phase Stepper */}
      <Card>
        <CardContent className="pt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge
                variant={
                  progress.phase === "complete"
                    ? "success"
                    : progress.phase === "error"
                    ? "danger"
                    : running
                    ? "info"
                    : "neutral"
                }
              >
                {progress.phase.toUpperCase()}
              </Badge>
              <span className="text-sm font-medium text-slate-800" aria-live="polite">
                {progress.message}
              </span>
            </div>
            <span className="text-xs font-semibold tabular-nums text-slate-500">
              {progress.percent}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Network test progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.percent}
            className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
          >
            <div
              className="h-full rounded-full bg-sky-600 transition-all duration-300"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
            {[
              { id: "latency", label: "1. Latency & Jitter", minPct: 10, donePct: 31 },
              { id: "download", label: "2. Download", minPct: 35, donePct: 66 },
              { id: "upload", label: "3. Upload", minPct: 70, donePct: 95 },
              { id: "saving", label: "4. Save Record", minPct: 96, donePct: 100 },
            ].map((stage) => {
              const isDone =
                progress.phase === "complete" || progress.percent >= stage.donePct;
              const isCurrent =
                running &&
                (progress.phase === stage.id ||
                  (progress.percent >= stage.minPct && progress.percent < stage.donePct));
              return (
                <div
                  key={stage.id}
                  className={`rounded-lg border px-2.5 py-1.5 font-medium ${
                    isDone
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                      : isCurrent
                      ? "border-sky-300 bg-sky-50 text-sky-800"
                      : "border-slate-200 bg-slate-50 text-slate-500"
                  }`}
                >
                  {stage.label}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Primary Measurement Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center gap-1.5">
              <ArrowDown className="h-4 w-4 text-sky-600" />
              Download Throughput
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatMbps(displayDownload)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Progressive uncached HTTP GET
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center gap-1.5">
              <ArrowUp className="h-4 w-4 text-emerald-600" />
              Upload Throughput
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatMbps(displayUpload)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Uncached HTTP POST byte stream
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-amber-600" />
              Round-Trip Latency
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatMs(displayLatency)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            HTTP probe average response time
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-indigo-600" />
              Timing Jitter
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatMs(displayJitter)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Probe-to-probe RTT variance
          </CardContent>
        </Card>
      </div>

      {/* Next Actions after Test */}
      {latestSaved && (
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Use This Measurement in Diagnostics or Reporting
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Attach measurement <code className="font-mono">{latestSaved.id.slice(0, 8)}</code>{" "}
                directly to an AI Troubleshooting session or Community Problem Report.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/diagnosis?measurementId=${encodeURIComponent(latestSaved.id)}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <BrainCircuit className="h-3.5 w-3.5" />
                Diagnose with AI
              </Link>
              <Link
                href={`/report?measurementId=${encodeURIComponent(latestSaved.id)}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileWarning className="h-3.5 w-3.5" />
                Attach to Report
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Browser Network Information API */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Wifi className="h-4 w-4 text-sky-600" />
            Browser Network Information Hint (Optional Web API)
          </CardTitle>
          <CardDescription>
            Browser-reported link metadata where supported (`navigator.connection`). Not all
            browsers expose this API.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!connInfo ? (
            <Skeleton className="h-12 w-full" />
          ) : connInfo.supported ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-sm">
              <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
                <div className="text-xs text-slate-500">Connection Type</div>
                <div className="mt-0.5 font-medium text-slate-900">
                  {connInfo.connectionType || "Unknown"}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
                <div className="text-xs text-slate-500">Effective Class</div>
                <div className="mt-0.5 font-medium uppercase text-slate-900">
                  {connInfo.effectiveType || "—"}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
                <div className="text-xs text-slate-500">Browser Downlink Hint</div>
                <div className="mt-0.5 font-medium tabular-nums text-slate-900">
                  {connInfo.downlinkHintMbps !== null
                    ? `${connInfo.downlinkHintMbps} Mbps`
                    : "—"}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
                <div className="text-xs text-slate-500">Browser RTT / Data Saver</div>
                <div className="mt-0.5 font-medium tabular-nums text-slate-900">
                  {connInfo.rttHintMs !== null ? `${connInfo.rttHintMs} ms` : "—"} ·{" "}
                  {connInfo.saveData ? "Saver On" : "Normal"}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              Your current browser does not support{" "}
              <code className="font-mono">navigator.connection</code> (common on Safari,
              Firefox, and some desktop browsers). The active HTTP download, upload, and
              latency probes above still work normally.
            </div>
          )}
        </CardContent>
      </Card>

      {/* Measurement History */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Measurement History</CardTitle>
          <CardDescription>
            Stored genuine browser test runs. Click Diagnose to analyze any run with AI.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {historyLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : history.length === 0 ? (
            <EmptyState
              title="No measurements recorded yet"
              description="Run your first Smart Network Test above to record real download, upload, and latency benchmarks."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="pb-2 font-medium">When</th>
                    <th className="pb-2 font-medium">Download</th>
                    <th className="pb-2 font-medium">Upload</th>
                    <th className="pb-2 font-medium">Latency</th>
                    <th className="pb-2 font-medium">Connection Hint</th>
                    <th className="pb-2 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 text-xs text-slate-500 whitespace-nowrap">
                        {formatRelativeTime(m.createdAt)}
                      </td>
                      <td className="py-2.5 font-medium tabular-nums text-slate-900">
                        {formatMbps(m.downloadMbps)}
                      </td>
                      <td className="py-2.5 font-medium tabular-nums text-slate-900">
                        {formatMbps(m.uploadMbps)}
                      </td>
                      <td className="py-2.5 tabular-nums text-slate-700">
                        {formatMs(m.latencyMs)}
                      </td>
                      <td className="py-2.5 text-xs text-slate-600">
                        {m.connectionType || "Unavailable"}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <Link
                            href={`/diagnosis?measurementId=${encodeURIComponent(m.id)}`}
                            className="text-xs font-medium text-sky-700 hover:text-sky-800"
                          >
                            Diagnose →
                          </Link>
                          <Link
                            href={`/report?measurementId=${encodeURIComponent(m.id)}`}
                            className="text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            Report
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
