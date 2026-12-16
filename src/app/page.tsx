"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  Database,
  FileWarning,
  Radio,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Skeleton,
} from "@/components/ui";
import { formatMbps, formatMs } from "@/lib/utils";

interface OverviewSummary {
  storageMode: string;
  geminiConfigured: boolean;
  totalReports: number;
  totalMeasurements: number;
  totalAnalyses: number;
  averageDownloadMbps: number | null;
  averageLatencyMs: number | null;
}

export default function HomePage() {
  const [summary, setSummary] = useState<OverviewSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/insights", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || `Telemetry API returned HTTP ${res.status}`);
        }
        return (await res.json()) as OverviewSummary;
      })
      .then((data) => {
        if (active) {
          setErrorMsg(null);
          setSummary(data);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof Error ? err.message : "Unable to load live platform summary."
          );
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
      {/* Hero Section */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <Badge variant="info">
            <Radio className="h-3.5 w-3.5" />
            Telecommunication Diagnostics
          </Badge>
          {summary && (
            <Badge variant={summary.storageMode === "mongodb" ? "success" : "neutral"}>
              <Database className="h-3 w-3" />
              {summary.storageMode === "mongodb"
                ? "MongoDB Atlas Connected"
                : "Local Dev Store"}
            </Badge>
          )}
          {summary && (
            <Badge variant={summary.geminiConfigured ? "success" : "warning"}>
              <Sparkles className="h-3 w-3" />
              {summary.geminiConfigured
                ? "Gemini API Key Configured"
                : "Rule-Based Engine Active (Gemini Key Unset)"}
            </Badge>
          )}
        </div>

        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Understand Your Network. Diagnose the Problem. Get Smarter Solutions.
        </h1>
        <p className="mt-3 max-w-3xl text-sm sm:text-base leading-relaxed text-slate-600">
          SignalSense AI combines real application-level browser network tests, community
          area reports, deterministic telecom troubleshooting rules, and Gemini AI
          explanations—helping mobile users pinpoint why connections stall without
          guessing or fabricating carrier telemetry.
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/test"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-sky-600 px-5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-sky-700"
          >
            <Activity className="h-4 w-4" />
            Run Smart Network Test
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/diagnosis"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-slate-800"
          >
            <BrainCircuit className="h-4 w-4" />
            Launch AI Troubleshooter
          </Link>
          <Link
            href="/report"
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <FileWarning className="h-4 w-4" />
            Report Area Issue
          </Link>
        </div>
      </section>

      {/* Live Stored Telemetry Snapshot */}
      <section aria-label="Platform Telemetry Snapshot" className="space-y-3">
        {errorMsg && (
          <ErrorState title="Telemetry Summary Unavailable" message={errorMsg} />
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-1">
              <CardDescription>Recorded Speed Tests</CardDescription>
              <CardTitle className="text-2xl tabular-nums">
                {loading ? (
                  <Skeleton className="h-8 w-16" />
                ) : summary ? (
                  summary.totalMeasurements
                ) : (
                  "—"
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-500">
              Genuine browser HTTP probe runs stored
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-1">
              <CardDescription>Avg Measured Download</CardDescription>
              <CardTitle className="text-2xl tabular-nums">
                {loading ? (
                  <Skeleton className="h-8 w-24" />
                ) : (
                  formatMbps(summary?.averageDownloadMbps)
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-500">
              Application-level HTTP throughput mean
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-1">
              <CardDescription>Avg Measured Latency</CardDescription>
              <CardTitle className="text-2xl tabular-nums">
                {loading ? (
                  <Skeleton className="h-8 w-20" />
                ) : (
                  formatMs(summary?.averageLatencyMs)
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-500">
              HTTP round-trip response timing
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-1">
              <CardDescription>Community Reports</CardDescription>
              <CardTitle className="text-2xl tabular-nums">
                {loading ? (
                  <Skeleton className="h-8 w-16" />
                ) : summary ? (
                  summary.totalReports
                ) : (
                  "—"
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-500">
              {summary
                ? `Area issues logged across ${summary.totalAnalyses} AI diagnoses`
                : "Database telemetry unavailable"}
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Core Workflow Cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="flex flex-col justify-between">
          <CardHeader>
            <div className="flex items-center gap-2 text-sky-600 mb-1">
              <Activity className="h-5 w-5" />
              <span className="text-xs font-semibold uppercase tracking-wider">Step 1</span>
            </div>
            <CardTitle>Smart Network Test</CardTitle>
            <CardDescription>
              Measure real download speed, upload speed, HTTP latency, jitter, and
              supported browser Network Information API hints.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            <Link
              href="/test"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 hover:text-sky-800"
            >
              Open Smart Network Test <ArrowRight className="h-4 w-4" />
            </Link>
          </CardContent>
        </Card>

        <Card className="flex flex-col justify-between">
          <CardHeader>
            <div className="flex items-center gap-2 text-amber-600 mb-1">
              <FileWarning className="h-5 w-5" />
              <span className="text-xs font-semibold uppercase tracking-wider">Step 2</span>
            </div>
            <CardTitle>Network Problem Reporter</CardTitle>
            <CardDescription>
              Log operator, district, approximate neighborhood, generation (2G–5G), and
              indoor/outdoor context with optional attached test telemetry.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            <Link
              href="/report"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 hover:text-sky-800"
            >
              Submit a Network Report <ArrowRight className="h-4 w-4" />
            </Link>
          </CardContent>
        </Card>

        <Card className="flex flex-col justify-between">
          <CardHeader>
            <div className="flex items-center gap-2 text-emerald-600 mb-1">
              <BrainCircuit className="h-5 w-5" />
              <span className="text-xs font-semibold uppercase tracking-wider">Step 3</span>
            </div>
            <CardTitle>AI Network Troubleshooter</CardTitle>
            <CardDescription>
              Combines deterministic rules + Gemini structured JSON reasoning to separate
              verified evidence from hypotheses, with guaranteed fallback.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            <Link
              href="/diagnosis"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 hover:text-sky-800"
            >
              Diagnose Network Issue <ArrowRight className="h-4 w-4" />
            </Link>
          </CardContent>
        </Card>

        <Card className="flex flex-col justify-between">
          <CardHeader>
            <div className="flex items-center gap-2 text-indigo-600 mb-1">
              <BarChart3 className="h-5 w-5" />
              <span className="text-xs font-semibold uppercase tracking-wider">Step 4</span>
            </div>
            <CardTitle>Community Network Insights</CardTitle>
            <CardDescription>
              Explore operator, category, and approximate area clusters built strictly from
              stored reports and real measurements.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            <Link
              href="/insights"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 hover:text-sky-800"
            >
              View Insights Dashboard <ArrowRight className="h-4 w-4" />
            </Link>
          </CardContent>
        </Card>
      </section>

      {/* Honest Methodology & Boundaries */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Measurement Transparency & Privacy Boundaries
            </h2>
            <ul className="grid grid-cols-1 gap-1.5 text-xs text-slate-600 sm:grid-cols-2">
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                Browser measurements test application-level HTTP throughput and RTT, not
                official carrier RF tower telemetry.
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                Only approximate district and area names are collected—no GPS coordinates,
                phone numbers, or personal identifiers.
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                User-reported issues are always separated from measured speed metrics in
                analytics.
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                AI diagnostics cite supporting evidence and explicitly note uncertainty.
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
