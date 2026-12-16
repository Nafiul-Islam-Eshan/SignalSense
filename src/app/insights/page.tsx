"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  BarChart3,
  FileWarning,
  Filter,
  Info,
  MapPin,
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
  Select,
  Skeleton,
} from "@/components/ui";
import type { InsightsData } from "@/lib/db";
import {
  ISSUE_CATEGORIES,
  NETWORK_GENERATIONS,
  PRESET_OPERATORS,
} from "@/lib/schemas";
import { formatMbps, formatMs, formatRelativeTime } from "@/lib/utils";

function HorizontalBarChart({
  items,
  barColor = "bg-sky-600",
  emptyTitle,
  emptyDescription,
}: {
  items: Array<{ label: string; count: number }>;
  barColor?: string;
  emptyTitle: string;
  emptyDescription: string;
}) {
  if (items.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  const max = Math.max(...items.map((i) => i.count), 1);

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct = Math.max(4, Math.round((item.count / max) * 100));
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 truncate pr-2">
                {item.label}
              </span>
              <span className="tabular-nums font-semibold text-slate-900">
                {item.count}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full ${barColor}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function InsightsPage() {
  const [data, setData] = useState<InsightsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [operatorFilter, setOperatorFilter] = useState("");
  const [networkFilter, setNetworkFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");

  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams();
    if (operatorFilter) params.set("operator", operatorFilter);
    if (networkFilter) params.set("networkType", networkFilter);
    if (categoryFilter) params.set("issueCategory", categoryFilter);
    return params.toString();
  }, [operatorFilter, networkFilter, categoryFilter]);

  const fetchInsights = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/insights?${buildQueryString()}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Failed to load insights (HTTP ${res.status})`);
      }
      const json = (await res.json()) as InsightsData;
      setData(json);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load insights.");
    } finally {
      setLoading(false);
    }
  }, [buildQueryString]);

  useEffect(() => {
    let active = true;
    fetch(`/api/insights?${buildQueryString()}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || `Failed to load insights (HTTP ${res.status})`);
        }
        return (await res.json()) as InsightsData;
      })
      .then((json) => {
        if (active) {
          setErrorMsg(null);
          setData(json);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : "Failed to load insights.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [buildQueryString]);

  const hasActiveFilters = Boolean(operatorFilter || networkFilter || categoryFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Community Network Insights
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Aggregated analytics computed strictly from stored community reports and real
            browser speed measurements.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchInsights} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh Data
        </Button>
      </div>

      {/* Statistical Honesty Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <p className="leading-relaxed">
          <strong>Interpretation Notice:</strong> Community report counts and measured
          browser throughput are shown separately. A small number of user reports in a
          district or area is informational only and does <strong>not</strong> prove an
          official regional carrier outage.
        </p>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mr-1">
              <Filter className="h-3.5 w-3.5 text-slate-500" />
              Report Filters:
            </div>

            <div className="w-full sm:w-44">
              <Select
                aria-label="Filter by operator"
                value={operatorFilter}
                onChange={(e) => setOperatorFilter(e.target.value)}
              >
                <option value="">All Operators</option>
                {PRESET_OPERATORS.filter((o) => o !== "Other").map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </Select>
            </div>

            <div className="w-full sm:w-40">
              <Select
                aria-label="Filter by network generation"
                value={networkFilter}
                onChange={(e) => setNetworkFilter(e.target.value)}
              >
                <option value="">All Generations</option>
                {NETWORK_GENERATIONS.map((gen) => (
                  <option key={gen} value={gen}>
                    {gen}
                  </option>
                ))}
              </Select>
            </div>

            <div className="w-full sm:w-56">
              <Select
                aria-label="Filter by problem category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="">All Problem Categories</option>
                {ISSUE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            </div>

            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setOperatorFilter("");
                  setNetworkFilter("");
                  setCategoryFilter("");
                }}
              >
                Clear Filters
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {errorMsg && <ErrorState message={errorMsg} onRetry={fetchInsights} />}

      {/* KPI Section: Explicitly split Community Reports vs Measured Telemetry */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center gap-1.5">
              <FileWarning className="h-4 w-4 text-amber-600" />
              Total Community Reports
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {loading ? <Skeleton className="h-8 w-16" /> : data?.totalReports ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            User-submitted issue logs{hasActiveFilters ? " (filtered)" : ""}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-sky-600" />
              Avg Measured Download
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {loading ? (
                <Skeleton className="h-8 w-24" />
              ) : (
                formatMbps(data?.averageDownloadMbps)
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Across {data?.totalMeasurements ?? 0} global speed test(s)
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-emerald-600" />
              Avg Measured Upload
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {loading ? (
                <Skeleton className="h-8 w-24" />
              ) : (
                formatMbps(data?.averageUploadMbps)
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Global HTTP POST throughput mean
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center gap-1.5">
              <BarChart3 className="h-4 w-4 text-indigo-600" />
              Avg Measured Latency
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {loading ? (
                <Skeleton className="h-8 w-20" />
              ) : (
                formatMs(data?.averageLatencyMs)
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Global HTTP round-trip mean
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Most Reported Problems</CardTitle>
            <CardDescription>
              Breakdown by symptom category from submitted reports.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-44 w-full" />
            ) : (
              <HorizontalBarChart
                items={data?.mostReportedProblems ?? []}
                barColor="bg-amber-500"
                emptyTitle="No problem reports yet"
                emptyDescription="Submit a Network Problem Report to populate issue category statistics."
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Operator-Wise Report Distribution</CardTitle>
            <CardDescription>
              Raw submission counts per operator (not normalized by subscriber share).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-44 w-full" />
            ) : (
              <HorizontalBarChart
                items={data?.operatorDistribution ?? []}
                barColor="bg-sky-600"
                emptyTitle="No operator data yet"
                emptyDescription="Operator counts appear once community reports are recorded."
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 2: Network Generation & Environment Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Reports by Network Generation</CardTitle>
            <CardDescription>
              Reported cellular generation (2G, 3G, 4G, 5G, Unknown).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-36 w-full" />
            ) : (
              <HorizontalBarChart
                items={data?.networkTypeDistribution ?? []}
                barColor="bg-indigo-600"
                emptyTitle="No generation data yet"
                emptyDescription="Generation distribution appears once reports are submitted."
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Indoor vs Outdoor Reports</CardTitle>
            <CardDescription>
              Environment context reported by community users.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-36 w-full" />
            ) : (
              <HorizontalBarChart
                items={data?.environmentDistribution ?? []}
                barColor="bg-emerald-600"
                emptyTitle="No environment data yet"
                emptyDescription="Indoor and outdoor counts appear once reports are recorded."
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Area-Wise Breakdown (Privacy-Safe Regional Cluster Table) & Daily Trend */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-sky-600" />
              Approximate Area Breakdown
            </CardTitle>
            <CardDescription>
              Reports grouped by approximate district and neighborhood (no exact GPS
              coordinates stored).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-44 w-full" />
            ) : !data || data.areaDistribution.length === 0 ? (
              <EmptyState
                title="No area clusters available"
                description="Once users report issues by district and area, regional clusters will appear here."
                action={
                  <Link
                    href="/report"
                    className="inline-flex h-9 items-center rounded-lg bg-sky-600 px-3.5 text-xs font-medium text-white hover:bg-sky-700"
                  >
                    Submit First Report
                  </Link>
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="pb-2 font-medium">Area / Neighborhood</th>
                      <th className="pb-2 font-medium">District</th>
                      <th className="pb-2 font-medium text-right">Reports</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.areaDistribution.map((row) => (
                      <tr key={`${row.district}-${row.area}`}>
                        <td className="py-2.5 font-medium text-slate-900">{row.area}</td>
                        <td className="py-2.5 text-slate-600">{row.district}</td>
                        <td className="py-2.5 text-right">
                          <Badge variant={row.count >= 5 ? "warning" : "neutral"}>
                            {row.count}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Daily Report Trend</CardTitle>
            <CardDescription>
              Submissions per day when enough historical data exists.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-44 w-full" />
            ) : !data || data.dailyReportTrend.length === 0 ? (
              <EmptyState
                title="Insufficient trend data"
                description="Daily report trends appear automatically as reports are submitted over time."
              />
            ) : (
              <div className="space-y-2.5">
                {data.dailyReportTrend.map((point) => {
                  const max = Math.max(
                    ...data.dailyReportTrend.map((p) => p.count),
                    1
                  );
                  const pct = Math.max(8, Math.round((point.count / max) * 100));
                  return (
                    <div key={point.date} className="flex items-center gap-3 text-xs">
                      <span className="w-24 shrink-0 font-mono text-slate-500">
                        {point.date}
                      </span>
                      <div className="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-indigo-600"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-6 text-right font-semibold tabular-nums text-slate-900">
                        {point.count}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Community Reports */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Community Reports</CardTitle>
          <CardDescription>
            Latest anonymized reports submitted by mobile users.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : !data || data.recentReports.length === 0 ? (
            <EmptyState
              title="No community reports recorded"
              description="Be the first to report a mobile network issue or run a Smart Network Test."
              action={
                <div className="flex gap-2">
                  <Link
                    href="/test"
                    className="inline-flex h-9 items-center rounded-lg bg-sky-600 px-3.5 text-xs font-medium text-white hover:bg-sky-700"
                  >
                    Run Speed Test
                  </Link>
                  <Link
                    href="/report"
                    className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Submit Report
                  </Link>
                </div>
              }
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentReports.map((r) => (
                <div
                  key={r.id}
                  className="py-3.5 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between"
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
                      {r.measurementSnapshot && (
                        <>
                          {" "}
                          · Attached test:{" "}
                          <span className="font-medium tabular-nums">
                            {formatMbps(r.measurementSnapshot.downloadMbps)} ↓ /{" "}
                            {formatMs(r.measurementSnapshot.latencyMs)}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                  <Link
                    href={`/diagnosis?reportId=${encodeURIComponent(r.id)}`}
                    className="shrink-0 text-xs font-medium text-sky-700 hover:text-sky-800"
                  >
                    Analyze with AI →
                  </Link>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
