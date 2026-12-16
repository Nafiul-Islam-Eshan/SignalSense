"use client";

import React from "react";
import { Crosshair, Filter, RotateCcw } from "lucide-react";
import { Button, Card, CardContent, Select } from "@/components/ui";
import type { MapFilterState } from "@/lib/map/map-types";
import {
  ISSUE_CATEGORIES,
  NETWORK_GENERATIONS,
  PRESET_OPERATORS,
} from "@/lib/schemas";

interface MapFiltersProps {
  filters: MapFilterState;
  onChange: (next: MapFilterState) => void;
  onReset: () => void;
  onLocateMe: () => void;
  locating: boolean;
  hasUserLocation: boolean;
  loading?: boolean;
}

export function MapFilters({
  filters,
  onChange,
  onReset,
  onLocateMe,
  locating,
  hasUserLocation,
  loading = false,
}: MapFiltersProps) {
  const hasActiveFilters = Boolean(
    filters.operator || filters.issueCategory || filters.networkType
  );

  return (
    <Card>
      <CardContent className="pt-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mr-1">
              <Filter className="h-3.5 w-3.5 text-slate-500" />
              Map Filters:
            </div>

            <div className="w-full sm:w-44">
              <Select
                aria-label="Filter map by operator"
                value={filters.operator}
                disabled={loading}
                onChange={(e) =>
                  onChange({ ...filters, operator: e.target.value })
                }
              >
                <option value="">All Operators</option>
                {PRESET_OPERATORS.filter((op) => op !== "Other").map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </Select>
            </div>

            <div className="w-full sm:w-56">
              <Select
                aria-label="Filter map by issue category"
                value={filters.issueCategory}
                disabled={loading}
                onChange={(e) =>
                  onChange({ ...filters, issueCategory: e.target.value })
                }
              >
                <option value="">All Issue Categories</option>
                {ISSUE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            </div>

            <div className="w-full sm:w-40">
              <Select
                aria-label="Filter map by network generation"
                value={filters.networkType}
                disabled={loading}
                onChange={(e) =>
                  onChange({ ...filters, networkType: e.target.value })
                }
              >
                <option value="">All Generations</option>
                {NETWORK_GENERATIONS.map((gen) => (
                  <option key={gen} value={gen}>
                    {gen}
                  </option>
                ))}
              </Select>
            </div>

            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onReset}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Clear Filters
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={locating}
              onClick={onLocateMe}
            >
              <Crosshair className="h-3.5 w-3.5 text-sky-600" />
              {hasUserLocation ? "Re-center Near Me" : "Use Approximate Location"}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
