import type {
  ENVIRONMENTS,
  ISSUE_CATEGORIES,
  NETWORK_GENERATIONS,
} from "@/lib/schemas";

export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];
export type NetworkGeneration = (typeof NETWORK_GENERATIONS)[number];
export type ReportEnvironment = (typeof ENVIRONMENTS)[number];

export interface MapReportMarker {
  id: string;
  operator: string;
  district: string;
  area: string;
  networkType: NetworkGeneration;
  issueCategory: IssueCategory;
  environment: ReportEnvironment;
  description: string;
  createdAt: string;
  latitude: number;
  longitude: number;
  coordinatePrecision: "approximate";
  measurementSnapshot?: {
    downloadMbps: number;
    uploadMbps: number;
    latencyMs: number;
    connectionType?: string | null;
  } | null;
}

export interface MapClusterItem {
  clusterId: string;
  latitude: number;
  longitude: number;
  count: number;
  markers: MapReportMarker[];
  isCluster: boolean;
}

export interface MapFilterState {
  operator: string;
  issueCategory: string;
  networkType: string;
}

export interface MapApiResponse {
  markers: MapReportMarker[];
  totalMatchedReports: number;
  mappedCount: number;
  unmappedCount: number;
  storageMode: string;
}

export interface IssueCategoryStyle {
  color: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
  shortLabel: string;
}
