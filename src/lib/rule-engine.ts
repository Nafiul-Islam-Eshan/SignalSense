import type {
  DiagnosisRequest,
  GeminiStructuredDiagnosis,
  NetworkReportRecord,
  RuleEngineFindings,
} from "./schemas";

export interface RuleAnalysisResult {
  findings: RuleEngineFindings;
  fallbackDiagnosis: GeminiStructuredDiagnosis;
}

/**
 * Deterministic rule-based network analysis layer.
 * Runs BEFORE Gemini to produce verifiable metrics, flags, and a complete
 * fallback diagnosis that operates independently if Gemini is unavailable.
 */
export function runDeterministicAnalysis(
  input: DiagnosisRequest,
  nearbyReports: NetworkReportRecord[]
): RuleAnalysisResult {
  const m = input.measurements;
  const dl = m?.downloadMbps ?? null;
  const ul = m?.uploadMbps ?? null;
  const lat = m?.latencyMs ?? null;
  const jit = m?.jitterMs ?? null;
  const conn = m?.connectionType ?? null;

  const flags: string[] = [];
  const observedSymptoms: string[] = [];
  const evidenceSummary: string[] = [];
  const possibleCauses: GeminiStructuredDiagnosis["possibleCauses"] = [];
  const recommendedSteps: GeminiStructuredDiagnosis["recommendedSteps"] = [];
  const additionalChecks: string[] = [];

  let severity = 15; // Baseline when a user seeks troubleshooting

  // 1. Evaluate Download Throughput
  if (dl !== null) {
    evidenceSummary.push(
      `Measured application-level download throughput: ${dl.toFixed(2)} Mbps (browser HTTP probe).`
    );
    if (dl < 2) {
      severity += 35;
      flags.push("severe-download-bottleneck");
      observedSymptoms.push(`Very low download throughput (${dl.toFixed(2)} Mbps)`);
    } else if (dl < 8) {
      severity += 20;
      flags.push("moderate-download-constraint");
      observedSymptoms.push(`Constrained download throughput (${dl.toFixed(2)} Mbps)`);
    } else if (dl >= 25) {
      evidenceSummary.push("Measured download throughput is sufficient for HD streaming and typical mobile browsing.");
    }
  } else {
    evidenceSummary.push("No live download throughput measurement was attached to this diagnosis.");
  }

  // 2. Evaluate Upload Throughput
  if (ul !== null) {
    evidenceSummary.push(
      `Measured application-level upload throughput: ${ul.toFixed(2)} Mbps (browser HTTP probe).`
    );
    if (ul < 1) {
      severity += 20;
      flags.push("severe-upload-bottleneck");
      observedSymptoms.push(`Severely limited upload speed (${ul.toFixed(2)} Mbps)`);
    } else if (dl !== null && dl > 10 && ul < dl * 0.1) {
      severity += 10;
      flags.push("upload-asymmetry");
      observedSymptoms.push(
        `Strong download-to-upload asymmetry (${dl.toFixed(1)} Mbps down vs ${ul.toFixed(2)} Mbps up)`
      );
    }
  }

  // 3. Evaluate Latency and Jitter
  if (lat !== null) {
    evidenceSummary.push(`Measured HTTP round-trip latency: ${Math.round(lat)} ms.`);
    if (lat > 250) {
      severity += 28;
      flags.push("high-latency-spike");
      observedSymptoms.push(`High round-trip latency (${Math.round(lat)} ms)`);
    } else if (lat > 120) {
      severity += 14;
      flags.push("elevated-latency");
      observedSymptoms.push(`Moderately elevated latency (${Math.round(lat)} ms)`);
    }
  }

  if (jit !== null) {
    evidenceSummary.push(`Measured latency jitter: ${Math.round(jit)} ms.`);
    if (jit > 60) {
      severity += 15;
      flags.push("high-jitter");
      observedSymptoms.push(`Unstable response timing with jitter of ${Math.round(jit)} ms`);
    }
  }

  if (conn && conn !== "Unavailable") {
    evidenceSummary.push(`Browser Network Information API reported connection hint: "${conn}".`);
  }

  // 4. Evaluate Reported Context
  const symptomsLower = input.symptomsText.toLowerCase();
  const issue = input.issueCategory ?? null;

  observedSymptoms.push(
    `User-reported issue (${input.networkType}, ${input.environment}): ${
      issue ? `${issue} — ` : ""
    }"${input.symptomsText.slice(0, 180)}${input.symptomsText.length > 180 ? "..." : ""}"`
  );
  evidenceSummary.push(
    `User context: ${input.operator || "Unspecified operator"} on ${input.networkType} (${input.environment}) in ${
      [input.area, input.district].filter(Boolean).join(", ") || "unspecified area"
    }.`
  );

  // Indoor attenuation check
  if (
    input.environment === "Indoor" &&
    (issue === "No Signal / Weak Reception" ||
      issue === "Frequent Disconnections" ||
      (dl !== null && dl < 8) ||
      symptomsLower.includes("indoor") ||
      symptomsLower.includes("room") ||
      symptomsLower.includes("building") ||
      symptomsLower.includes("basement"))
  ) {
    severity += 10;
    flags.push("indoor-attenuation-risk");
    possibleCauses.push({
      title: "Indoor Signal Attenuation & Building Obstruction",
      explanation:
        "Concrete walls, tinted glass, metal framing, and deep indoor rooms weaken higher-frequency cellular bands (especially 4G mid-band and 5G), reducing throughput and increasing packet retransmissions.",
      likelihood: "High",
      supportingEvidence: [
        `Environment reported as ${input.environment}.`,
        ...(dl !== null && dl < 8 ? [`Measured download speed was ${dl.toFixed(2)} Mbps.`] : []),
      ],
    });
    recommendedSteps.push({
      step: "Test near a window or outdoors briefly",
      reason:
        "Comparing speed and call stability near an exterior window helps distinguish indoor structural shielding from wider area degradation.",
      priority: "Immediate",
    });
  }

  // Legacy 2G / 3G radio check
  if (input.networkType === "2G" || input.networkType === "3G") {
    severity += 18;
    flags.push("legacy-generation-2g-3g");
    possibleCauses.push({
      title: `Device Connected on Legacy ${input.networkType} Radio`,
      explanation:
        `${input.networkType} has substantially lower spectral capacity and higher signaling latency than 4G LTE or 5G. Falling back to ${input.networkType} often causes slow data and timeouts even when signal bars appear full.`,
      likelihood: "High",
      supportingEvidence: [`Reported network generation: ${input.networkType}.`],
    });
    recommendedSteps.push({
      step: "Check Preferred Network Mode in device cellular settings",
      reason:
        "Ensure LTE/4G (or 5G/4G Auto) is enabled rather than 3G-only or 2G-only mode, and toggle Airplane Mode for 15 seconds to re-register on a newer cell band.",
      priority: "Immediate",
    });
  }

  // 4G/5G switching or instability
  if (
    issue === "4G/5G Switching Instability" ||
    issue === "Frequent Disconnections" ||
    symptomsLower.includes("switch") ||
    symptomsLower.includes("drop") ||
    symptomsLower.includes("disconnect") ||
    (jit !== null && jit > 60)
  ) {
    flags.push("radio-handover-or-instability");
    possibleCauses.push({
      title: "Cell Edge Handover or 4G/5G Mode Switching",
      explanation:
        "When a device sits on the boundary between 5G and 4G coverage (or overlapping sectors), repeated radio handovers can trigger brief stalls, high jitter, and dropped real-time sessions.",
      likelihood: input.networkType === "5G" || issue === "4G/5G Switching Instability" ? "High" : "Moderate",
      supportingEvidence: [
        ...(issue ? [`Reported category: ${issue}.`] : []),
        ...(jit !== null && jit > 60 ? [`Measured jitter reached ${Math.round(jit)} ms.`] : []),
      ],
    });
    recommendedSteps.push({
      step: "Temporarily lock network mode to 4G/LTE if 5G fluctuates",
      reason:
        "Testing on 4G/LTE alone eliminates unstable NSA 5G anchor switching and reveals whether throughput becomes steadier.",
      priority: "Diagnostic",
    });
  }

  // Congestion / Peak-hour / Bandwidth bottleneck hypothesis
  if (
    flags.includes("severe-download-bottleneck") ||
    flags.includes("moderate-download-constraint") ||
    flags.includes("high-latency-spike") ||
    flags.includes("elevated-latency") ||
    issue === "Slow Mobile Data" ||
    issue === "High Latency / Gaming Lag"
  ) {
    possibleCauses.push({
      title: "Possible Cell Sector Congestion or Backhaul Saturation",
      explanation:
        "Shared radio spectrum at a serving cell site can become congested during peak evening hours or in dense neighborhoods, causing lower throughput and queued packets (elevated latency/bufferbloat).",
      likelihood: (dl !== null && dl < 5) || (lat !== null && lat > 180) ? "Moderate" : "Low",
      supportingEvidence: [
        ...(dl !== null ? [`Download throughput measured at ${dl.toFixed(2)} Mbps.`] : []),
        ...(lat !== null ? [`Latency measured at ${Math.round(lat)} ms.`] : []),
        ...(issue ? [`Reported symptom category: ${issue}.`] : []),
      ],
    });
    recommendedSteps.push({
      step: "Retest during off-peak hours (e.g., late night or early morning)",
      reason:
        "If speeds and latency recover markedly off-peak in the same spot, local cell congestion is a likely contributor rather than a SIM or handset fault.",
      priority: "Diagnostic",
    });
  }

  // Device / VPN / Data Saver / Throttling checks
  possibleCauses.push({
    title: "Device Background Traffic, VPN, or Plan Data-Cap Shaping",
    explanation:
      "Active VPN tunnels, background OS/cloud backups, battery/data saver modes, or post-FUP carrier speed caps can reduce measured application throughput and inflate latency.",
    likelihood: "Low",
    supportingEvidence: [
      "Browser-level measurements include all active device overhead, VPN routing, and plan shaping.",
    ],
  });

  recommendedSteps.push({
    step: "Disable VPN, Data Saver, and pause background downloads, then retest",
    reason:
      "Removes local software bottlenecks and verifies whether the underlying mobile connection itself is constrained.",
    priority: "Immediate",
  });

  // 5. Community Report Correlation (strictly cautious!)
  const matchedCommunityCount = nearbyReports.length;
  let communityContextNote =
    "No matching recent community reports were found for this operator and area.";

  if (matchedCommunityCount > 0) {
    flags.push("community-reports-present");
    const sameCategoryCount = issue
      ? nearbyReports.filter((r) => r.issueCategory === issue).length
      : 0;
    communityContextNote =
      matchedCommunityCount >= 5
        ? `${matchedCommunityCount} recent community reports match this operator/area (${sameCategoryCount} in the same category). While suggestive of a shared local pattern, user reports alone cannot confirm an official carrier outage.`
        : `${matchedCommunityCount} recent community report(s) found for this operator/area. Small report counts are informational only and do not establish a regional outage.`;

    evidenceSummary.push(`Community context: ${communityContextNote}`);

    if (matchedCommunityCount >= 3) {
      severity += 10;
      possibleCauses.push({
        title: "Shared Local Area Pattern Reported by Community Users",
        explanation:
          "Multiple user-submitted reports exist in a similar area and operator, which could point toward localized coverage gaps or site congestion, though it cannot confirm carrier maintenance or outage status.",
        likelihood: matchedCommunityCount >= 5 ? "Moderate" : "Low",
        supportingEvidence: [communityContextNote],
      });
    }
  } else {
    evidenceSummary.push(`Community context: ${communityContextNote}`);
  }

  if (recommendedSteps.length < 3) {
    recommendedSteps.push({
      step: "Reset APN settings or test SIM in a second compatible handset",
      reason:
        "Isolates carrier provisioning/APN misconfiguration or handset antenna faults from local tower reception.",
      priority: "Escalation",
    });
  }

  recommendedSteps.push({
    step: "Share measurement timestamps and area details with operator support if persistent",
    reason:
      "If issues persist outdoors across multiple days and times, carrier support can check local site alarms that client tools cannot inspect.",
    priority: "Escalation",
  });

  additionalChecks.push(
    "Compare behavior over Wi-Fi vs mobile data on the same device to rule out app/server-side slowdowns.",
    "Check remaining high-speed data quota in your carrier app to confirm fair-usage throttling is not active.",
    "Run a follow-up Smart Network Test at a different time of day to observe variance."
  );

  // Clamp severity & compute health rating
  const clampedSeverity = Math.max(0, Math.min(100, severity));
  let healthRating: RuleEngineFindings["healthRating"] = "Good";
  if (clampedSeverity >= 70) healthRating = "Critical";
  else if (clampedSeverity >= 45) healthRating = "Degraded";
  else if (clampedSeverity >= 25) healthRating = "Fair";

  const hasMetrics = dl !== null || ul !== null || lat !== null;
  const hasLocation = Boolean(input.operator && (input.district || input.area));
  const confidenceLevel: GeminiStructuredDiagnosis["confidenceLevel"] =
    hasMetrics && hasLocation ? "Medium" : "Low";

  const confidenceRationale =
    hasMetrics && hasLocation
      ? "Medium confidence: both live application-level measurements and operator/area context were provided, but radio-layer RF metrics (RSRP/SINR) and carrier infrastructure status are inaccessible from a browser."
      : "Low confidence: partial telemetry was supplied (missing live speed/latency measurements or operator/area details), limiting diagnostic certainty.";

  const problemSummary = hasMetrics
    ? `Observed ${healthRating.toLowerCase()} application-level network performance (${
        dl !== null ? `${dl.toFixed(1)} Mbps down` : "download n/a"
      }, ${ul !== null ? `${ul.toFixed(1)} Mbps up` : "upload n/a"}, ${
        lat !== null ? `${Math.round(lat)} ms latency` : "latency n/a"
      }) alongside user-reported ${issue || "connectivity issues"} on ${input.networkType} (${input.environment}).`
    : `User reported ${issue || "mobile network difficulties"} on ${input.networkType} (${input.environment}) without attached live throughput/latency measurements.`;

  return {
    findings: {
      severityScore: clampedSeverity,
      healthRating,
      flags,
      matchedCommunityCount,
      communityContextNote,
    },
    fallbackDiagnosis: {
      problemSummary,
      observedSymptoms: observedSymptoms.slice(0, 8),
      possibleCauses: possibleCauses.slice(0, 5),
      evidenceSummary: evidenceSummary.slice(0, 8),
      confidenceLevel,
      confidenceRationale,
      recommendedSteps: recommendedSteps.slice(0, 7),
      additionalChecks,
      limitationsAndUncertainty: [
        "Browser-based tests measure application-level HTTP performance to this server, not official carrier RF diagnostics or last-mile radio KPIs (RSRP, RSRQ, SINR).",
        "SignalSense AI has no access to carrier core networks, tower telemetry, maintenance logs, or private outage feeds.",
        "Community reports reflect user-submitted observations and small report counts do not prove a regional outage.",
      ],
    },
  };
}
