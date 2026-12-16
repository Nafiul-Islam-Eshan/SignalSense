"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  BrainCircuit,
  CheckCircle2,
  Crosshair,
  FileWarning,
  MapPin,
  ShieldCheck,
  Trash2,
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
  Input,
  Label,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui";
import { LATEST_MEASUREMENT_STORAGE_KEY } from "@/lib/network-tester";
import { roundApproximateCoordinate } from "@/lib/map/map-utils";
import {
  ENVIRONMENTS,
  ISSUE_CATEGORIES,
  NETWORK_GENERATIONS,
  PRESET_OPERATORS,
  type NetworkMeasurementRecord,
  type NetworkReportRecord,
} from "@/lib/schemas";
import { formatMbps, formatMs, formatRelativeTime } from "@/lib/utils";

function ReportFormContent() {
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const [operatorSelect, setOperatorSelect] = useState<string>(PRESET_OPERATORS[0]);
  const [customOperator, setCustomOperator] = useState("");
  const [district, setDistrict] = useState("");
  const [area, setArea] = useState("");
  const [networkType, setNetworkType] =
    useState<(typeof NETWORK_GENERATIONS)[number]>("4G");
  const [issueCategory, setIssueCategory] =
    useState<(typeof ISSUE_CATEGORIES)[number]>("Slow Mobile Data");
  const [environment, setEnvironment] =
    useState<(typeof ENVIRONMENTS)[number]>("Indoor");
  const [description, setDescription] = useState("");

  const [measurements, setMeasurements] = useState<NetworkMeasurementRecord[]>([]);
  const [selectedMeasurementId, setSelectedMeasurementId] = useState<string>("");
  const [approxCoords, setApproxCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedReport, setSubmittedReport] = useState<{
    report: NetworkReportRecord;
    duplicate: boolean;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const queryMeasurementId = searchParams.get("measurementId") || "";

    fetch("/api/history?limit=15", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        const list: NetworkMeasurementRecord[] = Array.isArray(data?.measurements)
          ? data.measurements
          : [];

        try {
          const cached = sessionStorage.getItem(LATEST_MEASUREMENT_STORAGE_KEY);
          if (cached) {
            const parsed = JSON.parse(cached) as NetworkMeasurementRecord;
            if (parsed?.id && !list.some((m) => m.id === parsed.id)) {
              list.unshift(parsed);
            }
            if (!queryMeasurementId && parsed?.id) {
              setSelectedMeasurementId(parsed.id);
            }
          }
        } catch {
          // Ignore session storage errors
        }

        setMeasurements(list);
        if (queryMeasurementId) {
          setSelectedMeasurementId(queryMeasurementId);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [searchParams]);

  const selectedMeasurement =
    measurements.find((m) => m.id === selectedMeasurementId) ?? null;

  const resolvedOperator =
    operatorSelect === "Other" ? customOperator.trim() : operatorSelect;

  const handleAttachLocation = () => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      toast({
        title: "Geolocation unavailable",
        description: "Your browser does not support approximate location capture.",
        variant: "info",
      });
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const latitude = roundApproximateCoordinate(pos.coords.latitude);
        const longitude = roundApproximateCoordinate(pos.coords.longitude);
        setApproxCoords({ latitude, longitude });
        setLocating(false);
        toast({
          title: "Approximate coordinates attached",
          description: `Rounded to neighborhood grid (~1.1 km): ${latitude.toFixed(2)}, ${longitude.toFixed(2)}`,
          variant: "success",
        });
      },
      (err) => {
        setLocating(false);
        toast({
          title: "Location not attached",
          description:
            err.code === err.PERMISSION_DENIED
              ? "Permission denied—your report will still work without map coordinates."
              : "Could not read device location.",
          variant: "info",
        });
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 120000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (resolvedOperator.length < 2) {
      setFormError("Please specify your mobile operator.");
      return;
    }
    if (district.trim().length < 2 || area.trim().length < 2) {
      setFormError("Please enter both district and approximate area.");
      return;
    }
    if (description.trim().length < 10) {
      setFormError("Please describe the network issue in at least 10 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operator: resolvedOperator,
          district: district.trim(),
          area: area.trim(),
          networkType,
          issueCategory,
          environment,
          description: description.trim(),
          measurementId: selectedMeasurement?.id ?? null,
          measurementSnapshot: selectedMeasurement
            ? {
                downloadMbps: selectedMeasurement.downloadMbps,
                uploadMbps: selectedMeasurement.uploadMbps,
                latencyMs: selectedMeasurement.latencyMs,
                connectionType: selectedMeasurement.connectionType ?? null,
              }
            : null,
          latitude: approxCoords?.latitude ?? null,
          longitude: approxCoords?.longitude ?? null,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Submission failed (HTTP ${res.status})`);
      }

      setSubmittedReport({
        report: data.report,
        duplicate: Boolean(data.duplicate),
      });

      toast({
        title: data.duplicate ? "Duplicate report prevented" : "Network report submitted",
        description: data.duplicate
          ? "A matching report was already submitted recently."
          : "Thank you—your report is now included in Community Insights.",
        variant: data.duplicate ? "info" : "success",
      });

      if (!data.duplicate) {
        setDescription("");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to submit report.";
      setFormError(msg);
      toast({ title: "Submission failed", description: msg, variant: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Network Problem Reporter
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Report mobile connectivity problems by operator and approximate area to improve
          community diagnostics.
        </p>
      </div>

      {/* Privacy Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        <p>
          <strong>Privacy first:</strong> Enter only your district and general
          neighborhood/area (for example, <em>Dhaka</em> / <em>Dhanmondi</em>). Do not
          include street addresses, phone numbers, or personal identifiers.
        </p>
      </div>

      {submittedReport && (
        <Card className="border-emerald-200 bg-emerald-50/50">
          <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {submittedReport.duplicate
                    ? "Recent Matching Report Found"
                    : "Report Recorded Successfully"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {submittedReport.report.operator} · {submittedReport.report.area},{" "}
                  {submittedReport.report.district} ({submittedReport.report.networkType} ·{" "}
                  {submittedReport.report.issueCategory})
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/diagnosis?reportId=${encodeURIComponent(submittedReport.report.id)}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <BrainCircuit className="h-3.5 w-3.5" />
                Diagnose This Report
              </Link>
              <Link
                href="/insights"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                View Insights
              </Link>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSubmittedReport(null)}
              >
                Dismiss
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileWarning className="h-4 w-4 text-amber-600" />
            Issue Details
          </CardTitle>
          <CardDescription>
            All fields except attached speed test results are required.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            {formError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
              >
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="operator">Mobile Operator</Label>
                <Select
                  id="operator"
                  value={operatorSelect}
                  onChange={(e) => setOperatorSelect(e.target.value)}
                >
                  {PRESET_OPERATORS.map((op) => (
                    <option key={op} value={op}>
                      {op}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="networkType">Network Generation</Label>
                <Select
                  id="networkType"
                  value={networkType}
                  onChange={(e) =>
                    setNetworkType(
                      e.target.value as (typeof NETWORK_GENERATIONS)[number]
                    )
                  }
                >
                  {NETWORK_GENERATIONS.map((gen) => (
                    <option key={gen} value={gen}>
                      {gen}
                    </option>
                  ))}
                </Select>
              </div>

              {operatorSelect === "Other" && (
                <div className="sm:col-span-2">
                  <Label htmlFor="customOperator">Specify Operator Name</Label>
                  <Input
                    id="customOperator"
                    placeholder="e.g., Carrier name"
                    value={customOperator}
                    onChange={(e) => setCustomOperator(e.target.value)}
                    required
                  />
                </div>
              )}

              <div>
                <Label htmlFor="district">District / City</Label>
                <Input
                  id="district"
                  placeholder="e.g., Dhaka"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  required
                />
              </div>

              <div>
                <Label htmlFor="area">Approximate Area / Neighborhood</Label>
                <Input
                  id="area"
                  placeholder="e.g., Dhanmondi, Banani, Mirpur 10"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  required
                />
              </div>

              <div>
                <Label htmlFor="issueCategory">Problem Category</Label>
                <Select
                  id="issueCategory"
                  value={issueCategory}
                  onChange={(e) =>
                    setIssueCategory(e.target.value as (typeof ISSUE_CATEGORIES)[number])
                  }
                >
                  {ISSUE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="environment">Environment</Label>
                <Select
                  id="environment"
                  value={environment}
                  onChange={(e) =>
                    setEnvironment(e.target.value as (typeof ENVIRONMENTS)[number])
                  }
                >
                  {ENVIRONMENTS.map((env) => (
                    <option key={env} value={env}>
                      {env}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div>
              <Label htmlFor="description">Problem Description</Label>
              <Textarea
                id="description"
                placeholder="Describe when the issue occurs, signal bars shown, whether calls or data are affected, and if switching between 4G/5G changes anything..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
                minLength={10}
                maxLength={1000}
              />
              <div className="mt-1 flex justify-between text-xs text-slate-400">
                <span>Minimum 10 characters</span>
                <span>{description.length}/1000</span>
              </div>
            </div>

            {/* Optional Measurement Attachment */}
            <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-sky-600" />
                  <span className="text-sm font-medium text-slate-900">
                    Attach Network Test Result (Optional)
                  </span>
                </div>
                {!selectedMeasurement && (
                  <Link
                    href="/test"
                    className="text-xs font-medium text-sky-700 hover:text-sky-800"
                  >
                    Run a new speed test →
                  </Link>
                )}
              </div>

              {measurements.length > 0 ? (
                <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                  <Select
                    aria-label="Select measurement to attach"
                    value={selectedMeasurementId}
                    onChange={(e) => setSelectedMeasurementId(e.target.value)}
                  >
                    <option value="">None (no measurement)</option>
                    {measurements.map((m) => (
                      <option key={m.id} value={m.id}>
                        {formatRelativeTime(m.createdAt)} · {formatMbps(m.downloadMbps)} ↓ /{" "}
                        {formatMbps(m.uploadMbps)} ↑ · {formatMs(m.latencyMs)}
                      </option>
                    ))}
                  </Select>
                  {selectedMeasurement && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedMeasurementId("")}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear
                    </Button>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  No recent measurements found in this session. You can still submit a
                  report or run a Smart Network Test first.
                </p>
              )}

              {selectedMeasurement && (
                <div className="flex flex-wrap gap-2">
                  <Badge variant="info">
                    Down: {formatMbps(selectedMeasurement.downloadMbps)}
                  </Badge>
                  <Badge variant="success">
                    Up: {formatMbps(selectedMeasurement.uploadMbps)}
                  </Badge>
                  <Badge variant="neutral">
                    RTT: {formatMs(selectedMeasurement.latencyMs)}
                  </Badge>
                </div>
              )}
            </div>

            {/* Optional Approximate Map Coordinates (Opt-in only) */}
            <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-sky-600" />
                  <span className="text-sm font-medium text-slate-900">
                    Attach Approximate Map Pin (Optional)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={locating}
                    onClick={handleAttachLocation}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    {approxCoords ? "Update Pin" : "Use My Approximate Area"}
                  </Button>
                  {approxCoords && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setApproxCoords(null)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear
                    </Button>
                  )}
                </div>
              </div>
              <p className="text-xs text-slate-500">
                Only requested when you click the button. Coordinates are rounded to ~1.1 km
                precision before submission so your exact location is never stored.
              </p>
              {approxCoords && (
                <Badge variant="info" className="font-mono">
                  Approx grid: {approxCoords.latitude.toFixed(2)},{" "}
                  {approxCoords.longitude.toFixed(2)}
                </Badge>
              )}
            </div>

            <div className="flex items-center justify-end gap-3">
              <Button type="submit" size="lg" loading={submitting}>
                Submit Problem Report
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function ReportPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <ReportFormContent />
    </Suspense>
  );
}
