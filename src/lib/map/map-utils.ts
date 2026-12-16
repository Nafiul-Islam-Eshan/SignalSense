import { ISSUE_CATEGORIES, type NetworkReportRecord } from "../schemas.ts";
import type {
  IssueCategory,
  IssueCategoryStyle,
  MapClusterItem,
  MapReportMarker,
} from "./map-types.ts";

export const ISSUE_CATEGORY_STYLES: Record<IssueCategory, IssueCategoryStyle> = {
  "Slow Mobile Data": {
    color: "#0284c7",
    bgClass: "bg-sky-50",
    borderClass: "border-sky-200",
    textClass: "text-sky-700",
    shortLabel: "Slow Data",
  },
  "High Latency / Gaming Lag": {
    color: "#7c3aed",
    bgClass: "bg-violet-50",
    borderClass: "border-violet-200",
    textClass: "text-violet-700",
    shortLabel: "High Latency",
  },
  "Frequent Disconnections": {
    color: "#ea580c",
    bgClass: "bg-orange-50",
    borderClass: "border-orange-200",
    textClass: "text-orange-700",
    shortLabel: "Disconnections",
  },
  "No Signal / Weak Reception": {
    color: "#e11d48",
    bgClass: "bg-rose-50",
    borderClass: "border-rose-200",
    textClass: "text-rose-700",
    shortLabel: "Weak Signal",
  },
  "Voice Call Drop / Poor Call Quality": {
    color: "#dc2626",
    bgClass: "bg-red-50",
    borderClass: "border-red-200",
    textClass: "text-red-700",
    shortLabel: "Call Drop",
  },
  "4G/5G Switching Instability": {
    color: "#d97706",
    bgClass: "bg-amber-50",
    borderClass: "border-amber-200",
    textClass: "text-amber-800",
    shortLabel: "4G/5G Switching",
  },
  "Upload Bottleneck": {
    color: "#0d9488",
    bgClass: "bg-teal-50",
    borderClass: "border-teal-200",
    textClass: "text-teal-700",
    shortLabel: "Upload Limit",
  },
  Other: {
    color: "#475569",
    bgClass: "bg-slate-100",
    borderClass: "border-slate-300",
    textClass: "text-slate-700",
    shortLabel: "Other",
  },
};

export function getIssueCategoryStyle(category: string): IssueCategoryStyle {
  if ((ISSUE_CATEGORIES as readonly string[]).includes(category)) {
    return ISSUE_CATEGORY_STYLES[category as IssueCategory];
  }
  return ISSUE_CATEGORY_STYLES.Other;
}

/**
 * Validates that latitude and longitude are finite numbers within valid WGS84 bounds,
 * and rejects uninitialized (0, 0) coordinates.
 */
export function isValidCoordinatePair(
  latitude: unknown,
  longitude: unknown
): latitude is number {
  if (typeof latitude !== "number" || typeof longitude !== "number") {
    return false;
  }
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return false;
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return false;
  }
  // Reject uninitialized (0, 0) sentinel coordinates
  if (latitude === 0 && longitude === 0) {
    return false;
  }
  return true;
}

/**
 * Rounds coordinates to 2 decimal places (~1.1 km neighborhood grid) to protect
 * user privacy and prevent street-level geolocation exposure.
 */
export function roundApproximateCoordinate(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Converts a stored NetworkReportRecord into a privacy-safe MapReportMarker.
 * Returns null when valid coordinates are unavailable—never invents coordinates.
 */
export function toMapMarker(report: NetworkReportRecord): MapReportMarker | null {
  if (!isValidCoordinatePair(report.latitude, report.longitude)) {
    return null;
  }
  const lat = report.latitude as number;
  const lng = report.longitude as number;

  return {
    id: report.id,
    operator: report.operator,
    district: report.district,
    area: report.area,
    networkType: report.networkType,
    issueCategory: report.issueCategory,
    environment: report.environment,
    description: report.description,
    createdAt: report.createdAt,
    latitude: roundApproximateCoordinate(lat),
    longitude: roundApproximateCoordinate(lng),
    coordinatePrecision: "approximate",
    measurementSnapshot: report.measurementSnapshot ?? null,
  };
}

/**
 * Groups nearby markers into zoom-aware spatial grid clusters so dense areas
 * remain legible without requiring external Leaflet clustering plugins.
 */
export function clusterMapMarkers(
  markers: MapReportMarker[],
  zoom: number
): MapClusterItem[] {
  if (markers.length === 0) return [];

  // At high zoom (>= 14), keep individual approximate pins separated slightly if overlapping
  const cellDegrees =
    zoom >= 14 ? 0.004 : zoom >= 11 ? 0.025 : zoom >= 8 ? 0.12 : 0.6;

  const buckets = new Map<string, MapReportMarker[]>();
  for (const marker of markers) {
    const latKey = Math.floor(marker.latitude / cellDegrees);
    const lngKey = Math.floor(marker.longitude / cellDegrees);
    const key = `${latKey}:${lngKey}`;
    const list = buckets.get(key);
    if (list) {
      list.push(marker);
    } else {
      buckets.set(key, [marker]);
    }
  }

  const result: MapClusterItem[] = [];
  for (const [key, group] of buckets.entries()) {
    const avgLat = group.reduce((acc, m) => acc + m.latitude, 0) / group.length;
    const avgLng = group.reduce((acc, m) => acc + m.longitude, 0) / group.length;
    result.push({
      clusterId: `cluster-${key}`,
      latitude: avgLat,
      longitude: avgLng,
      count: group.length,
      markers: group,
      isCluster: group.length > 1,
    });
  }

  return result;
}
