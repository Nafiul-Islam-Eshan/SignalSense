"use client";

import React from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { ISSUE_CATEGORY_STYLES } from "@/lib/map/map-utils";
import { ISSUE_CATEGORIES } from "@/lib/schemas";

export function MapLegend() {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Map Legend & Marker Guide</CardTitle>
        <CardDescription className="text-xs">
          Marker colors represent user-reported issue categories placed on an approximate
          neighborhood grid (~1.1 km).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {ISSUE_CATEGORIES.map((category) => {
            const style = ISSUE_CATEGORY_STYLES[category];
            return (
              <div
                key={category}
                className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs"
              >
                <span
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-white shadow-xs"
                  style={{ backgroundColor: style.color }}
                />
                <span className="font-medium text-slate-700 truncate" title={category}>
                  {category}
                </span>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-white border-2 border-white shadow-xs"
            >
              3
            </span>
            <span>Numbered cluster (click to zoom in)</span>
          </div>
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-3.5 w-3.5 rounded-full border-2 border-white bg-sky-500 ring-4 ring-sky-200"
            />
            <span>Your approximate browser location (client-only, never uploaded)</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
