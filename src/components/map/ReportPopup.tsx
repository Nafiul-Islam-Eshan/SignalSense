"use client";

import React from "react";
import Link from "next/link";
import { Activity, BrainCircuit, Clock, MapPin } from "lucide-react";
import type { MapReportMarker } from "@/lib/map/map-types";
import { getIssueCategoryStyle } from "@/lib/map/map-utils";
import { formatMbps, formatMs, formatRelativeTime } from "@/lib/utils";

export function ReportPopup({ marker }: { marker: MapReportMarker }) {
  const style = getIssueCategoryStyle(marker.issueCategory);

  return (
    <div className="w-64 space-y-2.5 text-slate-800">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
          {marker.operator}
        </span>
        <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
          {marker.networkType}
        </span>
        <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
          {marker.environment}
        </span>
      </div>

      <div>
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full shrink-0"
            style={{ backgroundColor: style.color }}
          />
          <span>{marker.issueCategory}</span>
        </div>
        <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
          <MapPin className="h-3 w-3 shrink-0" />
          <span>
            {marker.area}, {marker.district} (approx.)
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
          <Clock className="h-3 w-3 shrink-0" />
          <span>{formatRelativeTime(marker.createdAt)}</span>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-slate-700 border-t border-slate-100 pt-2">
        {marker.description}
      </p>

      {marker.measurementSnapshot && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px] space-y-1">
          <div className="flex items-center gap-1 font-semibold text-slate-700">
            <Activity className="h-3 w-3 text-sky-600" />
            <span>Attached Speed Measurement</span>
          </div>
          <div className="flex flex-wrap gap-2 tabular-nums text-slate-700">
            <span>Down: {formatMbps(marker.measurementSnapshot.downloadMbps)}</span>
            <span>Up: {formatMbps(marker.measurementSnapshot.uploadMbps)}</span>
            <span>Ping: {formatMs(marker.measurementSnapshot.latencyMs)}</span>
          </div>
        </div>
      )}

      <div className="border-t border-slate-100 pt-2 flex items-center justify-between gap-2">
        <span className="text-[10px] text-slate-500">
          Community-submitted report (not official carrier status)
        </span>
        <Link
          href={`/diagnosis?reportId=${encodeURIComponent(marker.id)}`}
          className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
        >
          <BrainCircuit className="h-3 w-3" />
          Diagnose
        </Link>
      </div>
    </div>
  );
}
