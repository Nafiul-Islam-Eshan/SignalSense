"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  FileWarning,
  RefreshCw,
} from "lucide-react";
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
import type {
  DiagnosisRecord,
  NetworkMeasurementRecord,
  NetworkReportRecord,
} from "@/lib/schemas";
import { cn, formatMbps, formatMs, formatRelativeTime } from "@/lib/utils";

type HistoryTab = "measurements" | "reports" | "analyses";

interface HistoryResponse {
  measurements: NetworkMeasurementRecord[];
  reports: NetworkReportRecord[];
  analyses: DiagnosisRecord[];
  storageMode: string;
}

export default function HistoryPage() {
  const [tab, setTab] = useState<HistoryTab>("measurements");
  const [expandedAnalysisId, setExpandedAnalysisId] = useState<string | null>(null);
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/history?limit=40", { cache: "no-store" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Failed to load history (HTTP ${res.status})`);
      }
      const json = (await res.json()) as HistoryResponse;
      setData(json);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/history?limit=40", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || `Failed to load history (HTTP ${res.status})`);
        }
        return (await res.json()) as HistoryResponse;
      })
      .then((json) => {
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : "Failed to load history.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Measurement & Diagnosis History
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review past network speed tests, community reports, and saved AI
            troubleshooting sessions.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadHistory} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {errorMsg && <ErrorState message={errorMsg} onRetry={loadHistory} />}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="History categories"
        className="flex flex-wrap gap-2 border-b border-slate-200 pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "measurements"}
          onClick={() => setTab("measurements")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer",
            tab === "measurements"
              ? "bg-slate-900 text-white"
              : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
          )}
        >
          <Activity className="h-4 w-4" />
          Speed Tests ({data?.measurements.length ?? 0})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "reports"}
          onClick={() => setTab("reports")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer",
            tab === "reports"
              ? "bg-slate-900 text-white"
              : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
          )}
        >
          <FileWarning className="h-4 w-4" />
          Problem Reports ({data?.reports.length ?? 0})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "analyses"}
          onClick={() => setTab("analyses")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer",
            tab === "analyses"
              ? "bg-slate-900 text-white"
              : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
          )}
        >
          <BrainCircuit className="h-4 w-4" />
          AI Diagnoses ({data?.analyses.length ?? 0})
        </button>
      </div>

      {/* Tab Panels */}
      {loading ? (
        <Card>
          <CardContent className="space-y-3 pt-5">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </CardContent>
        </Card>
      ) : tab === "measurements" ? (
        <Card>
          <CardHeader>
            <CardTitle>Stored Speed Measurements</CardTitle>
            <CardDescription>
              Application-level HTTP throughput and latency runs.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!data || data.measurements.length === 0 ? (
              <EmptyState
                title="No speed tests recorded yet"
                description="Run a Smart Network Test to record real download, upload, and latency metrics."
                action={
                  <Link
                    href="/test"
                    className="inline-flex h-9 items-center rounded-lg bg-sky-600 px-3.5 text-xs font-medium text-white hover:bg-sky-700"
                  >
                    Run Network Test
                  </Link>
                }
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {data.measurements.map((m) => (
                  <div
                    key={m.id}
                    className="py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="info">{formatMbps(m.downloadMbps)} ↓</Badge>
                      <Badge variant="success">{formatMbps(m.uploadMbps)} ↑</Badge>
                      <Badge variant="neutral">{formatMs(m.latencyMs)} RTT</Badge>
                      {m.jitterMs !== null && m.jitterMs !== undefined && (
                        <Badge variant="neutral">{formatMs(m.jitterMs)} jitter</Badge>
                      )}
                      <span className="text-xs text-slate-500">
                        {m.connectionType || "No browser hint"} ·{" "}
                        {formatRelativeTime(m.createdAt)}
                      </span>
                    </div>
                    <div className="flex gap-3 text-xs font-medium">
                      <Link
                        href={`/diagnosis?measurementId=${encodeURIComponent(m.id)}`}
                        className="text-sky-700 hover:text-sky-800"
                      >
                        Diagnose →
                      </Link>
                      <Link
                        href={`/report?measurementId=${encodeURIComponent(m.id)}`}
                        className="text-slate-600 hover:text-slate-900"
                      >
                        Attach to Report
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : tab === "reports" ? (
        <Card>
          <CardHeader>
            <CardTitle>Submitted Problem Reports</CardTitle>
            <CardDescription>
              Area-level connectivity issues reported by users.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!data || data.reports.length === 0 ? (
              <EmptyState
                title="No problem reports submitted yet"
                description="Log an issue with your mobile operator and area to contribute to insights."
                action={
                  <Link
                    href="/report"
                    className="inline-flex h-9 items-center rounded-lg bg-sky-600 px-3.5 text-xs font-medium text-white hover:bg-sky-700"
                  >
                    Submit Report
                  </Link>
                }
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {data.reports.map((r) => (
                  <div
                    key={r.id}
                    className="py-3 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="info">{r.operator}</Badge>
                        <Badge variant="neutral">{r.networkType}</Badge>
                        <Badge variant="warning">{r.issueCategory}</Badge>
                        <Badge variant="neutral">{r.environment}</Badge>
                      </div>
                      <p className="text-sm text-slate-800">{r.description}</p>
                      <p className="text-xs text-slate-500">
                        {r.area}, {r.district} · {formatRelativeTime(r.createdAt)}
                      </p>
                    </div>
                    <Link
                      href={`/diagnosis?reportId=${encodeURIComponent(r.id)}`}
                      className="shrink-0 text-xs font-medium text-sky-700 hover:text-sky-800"
                    >
                      Diagnose →
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Saved AI Troubleshooting Analyses</CardTitle>
            <CardDescription>
              Historical structured diagnoses generated by rule engine and Gemini AI.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!data || data.analyses.length === 0 ? (
              <EmptyState
                title="No AI analyses saved yet"
                description="Run the AI Network Troubleshooter to generate a structured diagnosis."
                action={
                  <Link
                    href="/diagnosis"
                    className="inline-flex h-9 items-center rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    Launch Troubleshooter
                  </Link>
                }
              />
            ) : (
              <div className="space-y-3">
                {data.analyses.map((a) => {
                  const isExpanded = expandedAnalysisId === a.id;
                  return (
                    <div
                      key={a.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={
                              a.ruleFindings.healthRating === "Good"
                                ? "success"
                                : a.ruleFindings.healthRating === "Fair"
                                ? "info"
                                : a.ruleFindings.healthRating === "Degraded"
                                ? "warning"
                                : "danger"
                            }
                          >
                            {a.ruleFindings.healthRating}
                          </Badge>
                          <Badge variant="neutral">Confidence: {a.confidenceLevel}</Badge>
                          <Badge variant={a.engine === "gemini-ai" ? "success" : "neutral"}>
                            {a.engine === "gemini-ai" ? "Gemini AI" : "Deterministic Rules"}
                          </Badge>
                        </div>
                        <span className="text-xs text-slate-500">
                          {formatRelativeTime(a.createdAt)}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-slate-900">
                        {a.problemSummary}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-slate-600">
                          Top hypothesis: {a.possibleCauses[0]?.title || "N/A"} · Top step:{" "}
                          {a.recommendedSteps[0]?.step || "N/A"}
                        </p>
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() =>
                            setExpandedAnalysisId(isExpanded ? null : a.id)
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-900 cursor-pointer"
                        >
                          {isExpanded ? (
                            <>
                              Hide Details <ChevronUp className="h-3.5 w-3.5" />
                            </>
                          ) : (
                            <>
                              View Details <ChevronDown className="h-3.5 w-3.5" />
                            </>
                          )}
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="mt-2 space-y-3 border-t border-slate-200 pt-3 text-xs text-slate-700">
                          <div>
                            <h3 className="font-semibold text-slate-900 mb-1">
                              Possible Causes
                            </h3>
                            <ul className="space-y-1">
                              {a.possibleCauses.map((c, idx) => (
                                <li key={idx}>
                                  • <strong>{c.title}</strong> ({c.likelihood}):{" "}
                                  {c.explanation}
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <h3 className="font-semibold text-slate-900 mb-1">
                              Recommended Steps
                            </h3>
                            <ol className="list-decimal list-inside space-y-1">
                              {a.recommendedSteps.map((s, idx) => (
                                <li key={idx}>
                                  <strong>{s.step}</strong> ({s.priority}) — {s.reason}
                                </li>
                              ))}
                            </ol>
                          </div>
                          <div>
                            <h3 className="font-semibold text-slate-900 mb-1">
                              Limitations & Uncertainty
                            </h3>
                            <ul className="space-y-1 text-slate-600">
                              {a.limitationsAndUncertainty.map((l, idx) => (
                                <li key={idx}>• {l}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
