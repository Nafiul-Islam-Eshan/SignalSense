"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  Cpu,
  HelpCircle,
  Layers,
  ListChecks,
  ShieldAlert,
  Sparkles,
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
  ErrorState,
  Input,
  Label,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui";
import { LATEST_MEASUREMENT_STORAGE_KEY } from "@/lib/network-tester";
import {
  ENVIRONMENTS,
  ISSUE_CATEGORIES,
  NETWORK_GENERATIONS,
  PRESET_OPERATORS,
  type DiagnosisRecord,
  type NetworkMeasurementRecord,
  type NetworkReportRecord,
} from "@/lib/schemas";
import { cn, formatMbps, formatMs, formatRelativeTime } from "@/lib/utils";

function DiagnosisContent() {
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const [operatorSelect, setOperatorSelect] = useState<string>(PRESET_OPERATORS[0]);
  const [customOperator, setCustomOperator] = useState("");
  const [district, setDistrict] = useState("");
  const [area, setArea] = useState("");
  const [networkType, setNetworkType] =
    useState<(typeof NETWORK_GENERATIONS)[number]>("4G");
  const [environment, setEnvironment] =
    useState<(typeof ENVIRONMENTS)[number]>("Indoor");
  const [issueCategory, setIssueCategory] =
    useState<(typeof ISSUE_CATEGORIES)[number]>("Slow Mobile Data");
  const [symptomsText, setSymptomsText] = useState("");

  const [measurements, setMeasurements] = useState<NetworkMeasurementRecord[]>([]);
  const [selectedMeasurementId, setSelectedMeasurementId] = useState<string>("");
  const [linkedReportId, setLinkedReportId] = useState<string | null>(null);
  const [manualMetricsOpen, setManualMetricsOpen] = useState(false);
  const [manualDownload, setManualDownload] = useState("");
  const [manualUpload, setManualUpload] = useState("");
  const [manualLatency, setManualLatency] = useState("");

  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<DiagnosisRecord | null>(null);

  useEffect(() => {
    let active = true;
    const qMeasurementId = searchParams.get("measurementId") || "";
    const qReportId = searchParams.get("reportId") || "";

    const applyReportPrefill = (matchedReport: NetworkReportRecord) => {
      if (!active) return;
      setLinkedReportId(matchedReport.id);
      if (
        PRESET_OPERATORS.includes(
          matchedReport.operator as (typeof PRESET_OPERATORS)[number]
        )
      ) {
        setOperatorSelect(matchedReport.operator);
      } else {
        setOperatorSelect("Other");
        setCustomOperator(matchedReport.operator);
      }
      setDistrict(matchedReport.district);
      setArea(matchedReport.area);
      setNetworkType(matchedReport.networkType);
      setEnvironment(matchedReport.environment);
      setIssueCategory(matchedReport.issueCategory);
      setSymptomsText(matchedReport.description);
      if (matchedReport.measurementId) {
        setSelectedMeasurementId(matchedReport.measurementId);
      } else if (matchedReport.measurementSnapshot) {
        setSelectedMeasurementId("");
        setManualMetricsOpen(true);
        setManualDownload(String(matchedReport.measurementSnapshot.downloadMbps));
        setManualUpload(String(matchedReport.measurementSnapshot.uploadMbps));
        setManualLatency(String(matchedReport.measurementSnapshot.latencyMs));
      }
    };

    fetch("/api/history?limit=20", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(async (data) => {
        if (!active) return;
        const list: NetworkMeasurementRecord[] = Array.isArray(data?.measurements)
          ? data.measurements
          : [];
        const reports: NetworkReportRecord[] = Array.isArray(data?.reports)
          ? data.reports
          : [];

        try {
          const cached = sessionStorage.getItem(LATEST_MEASUREMENT_STORAGE_KEY);
          if (cached) {
            const parsed = JSON.parse(cached) as NetworkMeasurementRecord;
            if (parsed?.id && !list.some((m) => m.id === parsed.id)) {
              list.unshift(parsed);
            }
          }
        } catch {
          // Ignore storage read failure
        }

        setMeasurements(list);

        if (qMeasurementId) {
          setSelectedMeasurementId(qMeasurementId);
          setSymptomsText((prev) =>
            prev.trim()
              ? prev
              : "Running diagnostic analysis on my latest Smart Network Test measurement."
          );
        } else if (!qReportId && list.length > 0) {
          setSelectedMeasurementId(list[0].id);
        }

        if (qReportId) {
          const matchedReport = reports.find((r) => r.id === qReportId);
          if (matchedReport) {
            applyReportPrefill(matchedReport);
          } else {
            const singleRes = await fetch(
              `/api/reports?id=${encodeURIComponent(qReportId)}`,
              { cache: "no-store" }
            ).catch(() => null);
            if (singleRes && singleRes.ok) {
              const singleData = await singleRes.json().catch(() => null);
              if (singleData?.report) {
                applyReportPrefill(singleData.report);
              }
            }
          }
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

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (symptomsText.trim().length < 5) {
      setErrorMsg("Please describe your symptoms (at least 5 characters) to diagnose.");
      return;
    }

    setAnalyzing(true);
    try {
      const parseOptionalMetric = (raw: string, max: number) => {
        const trimmed = raw.trim();
        if (!trimmed) return null;
        const num = Number(trimmed);
        if (!Number.isFinite(num) || num < 0 || num > max) return NaN;
        return num;
      };

      let manualPayload:
        | {
            downloadMbps?: number | null;
            uploadMbps?: number | null;
            latencyMs?: number | null;
          }
        | undefined;

      if (!selectedMeasurement && manualMetricsOpen) {
        const dl = parseOptionalMetric(manualDownload, 10000);
        const ul = parseOptionalMetric(manualUpload, 10000);
        const lat = parseOptionalMetric(manualLatency, 60000);
        if (Number.isNaN(dl) || Number.isNaN(ul) || Number.isNaN(lat)) {
          setAnalyzing(false);
          setErrorMsg("Custom telemetry values must be valid non-negative numbers.");
          return;
        }
        if (dl !== null || ul !== null || lat !== null) {
          manualPayload = {
            downloadMbps: dl,
            uploadMbps: ul,
            latencyMs: lat,
          };
        }
      }

      const res = await fetch("/api/diagnosis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operator: resolvedOperator || undefined,
          district: district.trim() || undefined,
          area: area.trim() || undefined,
          networkType,
          environment,
          issueCategory,
          symptomsText: symptomsText.trim(),
          measurementId: selectedMeasurement?.id ?? null,
          reportId: linkedReportId,
          measurements: selectedMeasurement
            ? {
                downloadMbps: selectedMeasurement.downloadMbps,
                uploadMbps: selectedMeasurement.uploadMbps,
                latencyMs: selectedMeasurement.latencyMs,
                jitterMs: selectedMeasurement.jitterMs ?? null,
                connectionType:
                  selectedMeasurement.connectionType ??
                  selectedMeasurement.effectiveType ??
                  null,
              }
            : manualPayload,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Diagnosis failed (HTTP ${res.status})`);
      }

      setResult(data.diagnosis);
      toast({
        title: "Network diagnosis ready",
        description:
          data.diagnosis.engine === "gemini-ai"
            ? "Analyzed with rule engine + Gemini AI."
            : "Analyzed with deterministic troubleshooting rules.",
        variant: "success",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to run AI diagnosis.";
      setErrorMsg(msg);
      toast({ title: "Diagnosis error", description: msg, variant: "error" });
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          AI Network Troubleshooter
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Deterministic telecom rules combined with structured Gemini AI reasoning to
          separate observed facts from likely causes.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Input Panel */}
        <Card className="lg:col-span-5 h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BrainCircuit className="h-4 w-4 text-sky-600" />
              Diagnostic Context
            </CardTitle>
            <CardDescription>
              Combine a Smart Network Test with your device and location context.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAnalyze} className="space-y-4">
              {errorMsg && <ErrorState title="Validation / API Error" message={errorMsg} />}

              {linkedReportId && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
                  <span>
                    Pre-filled from report <code className="font-mono">{linkedReportId.slice(0, 8)}</code>
                  </span>
                  <button
                    type="button"
                    onClick={() => setLinkedReportId(null)}
                    className="font-medium text-sky-700 hover:text-sky-900 cursor-pointer"
                  >
                    Unlink
                  </button>
                </div>
              )}

              {/* Attached Measurement */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Activity className="h-3.5 w-3.5 text-sky-600" />
                    Attached Network Measurement
                  </span>
                  <Link
                    href="/test"
                    className="text-xs font-medium text-sky-700 hover:text-sky-800"
                  >
                    Run new test →
                  </Link>
                </div>
                <Select
                  aria-label="Select stored measurement"
                  value={selectedMeasurementId}
                  onChange={(e) => setSelectedMeasurementId(e.target.value)}
                >
                  <option value="">No stored measurement attached</option>
                  {measurements.map((m) => (
                    <option key={m.id} value={m.id}>
                      {formatRelativeTime(m.createdAt)} · {formatMbps(m.downloadMbps)} ↓ /{" "}
                      {formatMbps(m.uploadMbps)} ↑ · {formatMs(m.latencyMs)}
                    </option>
                  ))}
                </Select>
                {selectedMeasurement ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Badge variant="info">
                      DL {formatMbps(selectedMeasurement.downloadMbps)}
                    </Badge>
                    <Badge variant="success">
                      UL {formatMbps(selectedMeasurement.uploadMbps)}
                    </Badge>
                    <Badge variant="neutral">
                      RTT {formatMs(selectedMeasurement.latencyMs)}
                    </Badge>
                  </div>
                ) : (
                  <div className="pt-1 space-y-2">
                    <button
                      type="button"
                      onClick={() => setManualMetricsOpen((prev) => !prev)}
                      className="text-xs font-medium text-sky-700 hover:text-sky-800 cursor-pointer"
                    >
                      {manualMetricsOpen
                        ? "− Hide custom metrics"
                        : "+ Enter custom speed/latency metrics (optional)"}
                    </button>
                    {manualMetricsOpen && (
                      <div className="grid grid-cols-3 gap-2 pt-1">
                        <div>
                          <Label htmlFor="manual-dl" className="text-[11px] mb-1">
                            Down (Mbps)
                          </Label>
                          <Input
                            id="manual-dl"
                            type="number"
                            step="0.1"
                            min="0"
                            max="10000"
                            placeholder="e.g. 2.5"
                            value={manualDownload}
                            onChange={(e) => setManualDownload(e.target.value)}
                          />
                        </div>
                        <div>
                          <Label htmlFor="manual-ul" className="text-[11px] mb-1">
                            Up (Mbps)
                          </Label>
                          <Input
                            id="manual-ul"
                            type="number"
                            step="0.1"
                            min="0"
                            max="10000"
                            placeholder="e.g. 0.8"
                            value={manualUpload}
                            onChange={(e) => setManualUpload(e.target.value)}
                          />
                        </div>
                        <div>
                          <Label htmlFor="manual-lat" className="text-[11px] mb-1">
                            Ping (ms)
                          </Label>
                          <Input
                            id="manual-lat"
                            type="number"
                            step="1"
                            min="0"
                            max="60000"
                            placeholder="e.g. 160"
                            value={manualLatency}
                            onChange={(e) => setManualLatency(e.target.value)}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="diag-operator">Operator</Label>
                  <Select
                    id="diag-operator"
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
                  <Label htmlFor="diag-net">Network Generation</Label>
                  <Select
                    id="diag-net"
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
                    <Label htmlFor="diag-custom-op">Custom Operator</Label>
                    <Input
                      id="diag-custom-op"
                      placeholder="Enter carrier name"
                      value={customOperator}
                      onChange={(e) => setCustomOperator(e.target.value)}
                    />
                  </div>
                )}

                <div>
                  <Label htmlFor="diag-district">District (Optional)</Label>
                  <Input
                    id="diag-district"
                    placeholder="e.g., Dhaka"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                  />
                </div>

                <div>
                  <Label htmlFor="diag-area">Area (Optional)</Label>
                  <Input
                    id="diag-area"
                    placeholder="e.g., Banani"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                  />
                </div>

                <div>
                  <Label htmlFor="diag-env">Environment</Label>
                  <Select
                    id="diag-env"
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

                <div>
                  <Label htmlFor="diag-cat">Primary Symptom</Label>
                  <Select
                    id="diag-cat"
                    value={issueCategory}
                    onChange={(e) =>
                      setIssueCategory(
                        e.target.value as (typeof ISSUE_CATEGORIES)[number]
                      )
                    }
                  >
                    {ISSUE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div>
                <Label htmlFor="diag-symptoms">Observed Symptoms & Details</Label>
                <Textarea
                  id="diag-symptoms"
                  placeholder="Describe what you are experiencing (e.g., pages stall indoors during evening hours, video calls freeze, phone keeps dropping from 5G to 3G)..."
                  value={symptomsText}
                  onChange={(e) => setSymptomsText(e.target.value)}
                  required
                  minLength={5}
                  maxLength={1500}
                />
              </div>

              <Button type="submit" size="lg" className="w-full" loading={analyzing}>
                <Sparkles className="h-4 w-4" />
                Run AI Diagnosis
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Right Output Panel */}
        <div className="lg:col-span-7 space-y-5">
          {analyzing ? (
            <Card>
              <CardHeader>
                <CardTitle>Running Diagnostic Pipeline...</CardTitle>
                <CardDescription>
                  Evaluating deterministic telemetry rules, checking community reports, and
                  generating structured AI guidance.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-28 w-full" />
                <Skeleton className="h-24 w-full" />
              </CardContent>
            </Card>
          ) : !result ? (
            <Card>
              <CardContent className="py-14 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-sky-50 text-sky-600 border border-sky-200">
                  <BrainCircuit className="h-6 w-6" />
                </div>
                <h2 className="text-base font-semibold text-slate-900">
                  Ready to Analyze Your Connection
                </h2>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
                  Attach a Smart Network Test or describe your symptoms on the left. SignalSense
                  AI will return structured causes, supporting evidence, prioritized fixes,
                  and explicit limitations.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Header Status Card */}
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          result.ruleFindings.healthRating === "Good"
                            ? "success"
                            : result.ruleFindings.healthRating === "Fair"
                            ? "info"
                            : result.ruleFindings.healthRating === "Degraded"
                            ? "warning"
                            : "danger"
                        }
                      >
                        Health: {result.ruleFindings.healthRating}
                      </Badge>
                      <Badge
                        variant={
                          result.confidenceLevel === "High"
                            ? "success"
                            : result.confidenceLevel === "Medium"
                            ? "info"
                            : "warning"
                        }
                      >
                        Confidence: {result.confidenceLevel}
                      </Badge>
                    </div>

                    <Badge variant={result.engine === "gemini-ai" ? "success" : "neutral"}>
                      {result.engine === "gemini-ai" ? (
                        <>
                          <Sparkles className="h-3 w-3" />
                          Gemini AI ({result.modelUsed})
                        </>
                      ) : (
                        <>
                          <Cpu className="h-3 w-3" />
                          Deterministic Fallback Engine
                        </>
                      )}
                    </Badge>
                  </div>

                  <CardTitle className="mt-2 text-lg">Problem Summary</CardTitle>
                  <p className="text-sm leading-relaxed text-slate-700">
                    {result.problemSummary}
                  </p>
                </CardHeader>
                <CardContent className="space-y-3">
                  {result.fallbackReason && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <strong>Engine Note:</strong> {result.fallbackReason}
                    </div>
                  )}

                  <div>
                    <div className="flex justify-between text-xs font-medium text-slate-600 mb-1">
                      <span>Rule-Based Severity Index</span>
                      <span className="tabular-nums">{result.ruleFindings.severityScore}/100</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          result.ruleFindings.severityScore >= 70
                            ? "bg-rose-600"
                            : result.ruleFindings.severityScore >= 45
                            ? "bg-amber-500"
                            : "bg-sky-600"
                        )}
                        style={{ width: `${result.ruleFindings.severityScore}%` }}
                      />
                    </div>
                  </div>

                  <p className="text-xs text-slate-500">
                    <strong>Confidence Rationale:</strong> {result.confidenceRationale}
                  </p>

                  {result.ruleFindings.flags.length > 0 && (
                    <div className="pt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mr-1">
                        Rule Flags:
                      </span>
                      {result.ruleFindings.flags.map((flag) => (
                        <Badge key={flag} variant="neutral" className="font-mono text-[11px]">
                          {flag}
                        </Badge>
                      ))}
                    </div>
                  )}

                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    <strong>Community Context:</strong>{" "}
                    {result.ruleFindings.communityContextNote}
                  </div>
                </CardContent>
              </Card>

              {/* Symptoms & Evidence */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                      Observed Symptoms
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-1.5 text-xs text-slate-700">
                      {result.observedSymptoms.map((s, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" />
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Layers className="h-4 w-4 text-sky-600" />
                      Supplied Evidence
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-1.5 text-xs text-slate-700">
                      {result.evidenceSummary.map((ev, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
                          <span>{ev}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </div>

              {/* Possible Causes */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Possible Causes (Hypotheses)</CardTitle>
                  <CardDescription>
                    Ranked possibilities supported by your telemetry and context—never
                    confirmed carrier-side facts.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {result.possibleCauses.map((cause, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {cause.title}
                        </h3>
                        <Badge
                          variant={
                            cause.likelihood === "High"
                              ? "danger"
                              : cause.likelihood === "Moderate"
                              ? "warning"
                              : "neutral"
                          }
                        >
                          {cause.likelihood} Likelihood
                        </Badge>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-700">
                        {cause.explanation}
                      </p>
                      <div className="pt-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Supporting Evidence:
                        </span>
                        <ul className="mt-1 space-y-1 text-xs text-slate-600">
                          {cause.supportingEvidence.map((item, eIdx) => (
                            <li key={eIdx}>• {item}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* Recommended Steps */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <ListChecks className="h-4 w-4 text-emerald-600" />
                    Recommended Troubleshooting Steps
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {result.recommendedSteps.map((step, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-3 rounded-xl border border-slate-200 p-3.5"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {step.step}
                          </span>
                          <Badge
                            variant={
                              step.priority === "Immediate"
                                ? "info"
                                : step.priority === "Diagnostic"
                                ? "warning"
                                : "neutral"
                            }
                          >
                            {step.priority}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">{step.reason}</p>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* Additional Checks & Limitations */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm flex items-center gap-2">
                      <HelpCircle className="h-4 w-4 text-indigo-600" />
                      Additional Checks
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-1.5 text-xs text-slate-700">
                      {result.additionalChecks.map((check, idx) => (
                        <li key={idx}>• {check}</li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>

                <Card className="border-slate-300 bg-slate-50/70">
                  <CardHeader>
                    <CardTitle className="text-sm flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-slate-700" />
                      Limitations & Uncertainty
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-1.5 text-xs text-slate-600">
                      {result.limitationsAndUncertainty.map((lim, idx) => (
                        <li key={idx}>• {lim}</li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function DiagnosisPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <DiagnosisContent />
    </Suspense>
  );
}
