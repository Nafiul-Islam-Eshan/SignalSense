"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  FileWarning,
  Info,
  MapPin,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { MapFilters } from "@/components/map/MapFilters";
import { MapLegend } from "@/components/map/MapLegend";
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
import type { MapApiResponse, MapFilterState } from "@/lib/map/map-types";
import { roundApproximateCoordinate } from "@/lib/map/map-utils";

const NetworkMap = dynamic(() => import("@/components/map/NetworkMap"), {
  ssr: false,
  loading: () => <Skeleton className="h-[420px] sm:h-[520px] w-full rounded-xl" />,
});

const INITIAL_FILTERS: MapFilterState = {
  operator: "",
  issueCategory: "",
  networkType: "",
};

export default function NetworkMapPage() {
  const { toast } = useToast();

  const [filters, setFilters] = useState<MapFilterState>(INITIAL_FILTERS);
  const [data, setData] = useState<MapApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [locating, setLocating] = useState(false);
  const [userLocation, setUserLocation] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [recenterNonce, setRecenterNonce] = useState(0);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  const buildQuery = useCallback((f: MapFilterState) => {
    const params = new URLSearchParams();
    if (f.operator) params.set("operator", f.operator);
    if (f.issueCategory) params.set("issueCategory", f.issueCategory);
    if (f.networkType) params.set("networkType", f.networkType);
    return params.toString();
  }, []);

  const loadMapData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = buildQuery(filters);
      const res = await fetch(`/api/map${qs ? `?${qs}` : ""}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Failed to load map data (HTTP ${res.status})`);
      }
      const json = (await res.json()) as MapApiResponse;
      setData(json);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load map data.");
    } finally {
      setLoading(false);
    }
  }, [buildQuery, filters]);

  useEffect(() => {
    let active = true;
    const qs = buildQuery(filters);
    fetch(`/api/map${qs ? `?${qs}` : ""}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || `Failed to load map data (HTTP ${res.status})`);
        }
        return (await res.json()) as MapApiResponse;
      })
      .then((json) => {
        if (active) {
          setErrorMsg(null);
          setData(json);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : "Failed to load map data.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [buildQuery, filters]);

  const handleLocateMe = () => {
    setLocationNotice(null);

    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      const msg = "Browser geolocation is not supported on this device.";
      setLocationNotice(msg);
      toast({ title: "Location unavailable", description: msg, variant: "info" });
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const approxLat = roundApproximateCoordinate(pos.coords.latitude);
        const approxLng = roundApproximateCoordinate(pos.coords.longitude);
        setUserLocation({ latitude: approxLat, longitude: approxLng });
        setRecenterNonce((n) => n + 1);
        setLocating(false);
        toast({
          title: "Centered near your approximate area",
          description: "Location is rounded locally (~1.1 km) and not uploaded.",
          variant: "success",
        });
      },
      (geoErr) => {
        setLocating(false);
        const msg =
          geoErr.code === geoErr.PERMISSION_DENIED
            ? "Location permission was denied. You can still browse and filter community reports."
            : geoErr.code === geoErr.POSITION_UNAVAILABLE
            ? "Your device location is currently unavailable."
            : "Location request timed out. Please try again.";
        setLocationNotice(msg);
        toast({ title: "Location not used", description: msg, variant: "info" });
      },
      {
        enableHighAccuracy: false,
        timeout: 8000,
        maximumAge: 120000,
      }
    );
  };

  const hasActiveFilters = Boolean(
    filters.operator || filters.issueCategory || filters.networkType
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Community Network Map
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Explore privacy-preserving approximate locations of community-reported mobile
            network issues.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadMapData} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Link
            href="/report"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-xs font-medium text-white hover:bg-sky-700"
          >
            <FileWarning className="h-3.5 w-3.5" />
            Report Issue
          </Link>
        </div>
      </div>

      {/* Privacy & Interpretation Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        <p className="leading-relaxed">
          <strong>Privacy &amp; Accuracy Notice:</strong> Map pins display only reports with
          explicitly provided coordinates, rounded to an approximate neighborhood grid (~1.1
          km). Reports without coordinates are never assigned fabricated pins. Community
          markers reflect user observations—not official carrier coverage or confirmed
          network outages.
        </p>
      </div>

      {/* Filters */}
      <MapFilters
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters(INITIAL_FILTERS)}
        onLocateMe={handleLocateMe}
        locating={locating}
        hasUserLocation={Boolean(userLocation)}
        loading={loading}
      />

      {locationNotice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 text-xs text-sky-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
          <span>{locationNotice}</span>
        </div>
      )}

      {errorMsg && <ErrorState message={errorMsg} onRetry={loadMapData} />}

      {/* Map Summary Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Mapped Reports Shown</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {loading ? <Skeleton className="h-8 w-14" /> : data?.mappedCount ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Reports with valid approximate coordinates
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Reports Without Coordinates</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {loading ? <Skeleton className="h-8 w-14" /> : data?.unmappedCount ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            District/area text only (visible in Insights)
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Total Matching Reports</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {loading ? <Skeleton className="h-8 w-14" /> : data?.totalMatchedReports ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            {hasActiveFilters ? "Matching active filters" : "Across all stored reports"}
          </CardContent>
        </Card>
      </div>

      {/* Interactive Map Canvas or Informative Empty State */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-sky-600" />
                Regional Issue Map
              </CardTitle>
              <CardDescription>
                Drag to pan, scroll or use +/- controls to zoom, and click any marker or
                cluster for details.
              </CardDescription>
            </div>
            {data && (
              <Badge variant={data.mappedCount > 0 ? "info" : "neutral"}>
                {data.mappedCount} pin{data.mappedCount === 1 ? "" : "s"} plotted
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {loading && !data ? (
            <Skeleton className="h-[420px] sm:h-[520px] w-full rounded-xl" />
          ) : data && data.markers.length === 0 ? (
            <div className="space-y-4">
              <EmptyState
                title={
                  hasActiveFilters
                    ? "No mapped reports match these filters"
                    : "No reports with map coordinates yet"
                }
                description={
                  data.unmappedCount > 0
                    ? `${data.unmappedCount} community report(s) exist with district/area names only and no geographic coordinates. SignalSense AI never invents coordinates for unmapped reports.`
                    : "Submit a Network Problem Report and optionally attach an approximate map pin to see it plotted here."
                }
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    {hasActiveFilters && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setFilters(INITIAL_FILTERS)}
                      >
                        Reset Filters
                      </Button>
                    )}
                    <Link
                      href="/report"
                      className="inline-flex h-9 items-center rounded-lg bg-sky-600 px-3.5 text-xs font-medium text-white hover:bg-sky-700"
                    >
                      Submit Report with Pin
                    </Link>
                    <Link
                      href="/insights"
                      className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      View Area Table
                    </Link>
                  </div>
                }
              />
              {userLocation && (
                <NetworkMap
                  markers={[]}
                  userLocation={userLocation}
                  recenterNonce={recenterNonce}
                />
              )}
            </div>
          ) : (
            <NetworkMap
              markers={data?.markers ?? []}
              userLocation={userLocation}
              recenterNonce={recenterNonce}
            />
          )}
        </CardContent>
      </Card>

      {/* Map Legend */}
      <MapLegend />
    </div>
  );
}
