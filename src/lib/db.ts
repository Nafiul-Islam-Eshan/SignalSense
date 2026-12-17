import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { MongoClient, type Db } from "mongodb";
import type {
  DiagnosisRecord,
  MeasurementPayload,
  NetworkMeasurementRecord,
  NetworkReportRecord,
  ReportSubmission,
} from "./schemas";

export type StorageMode = "mongodb" | "local-fallback" | "unconfigured";

interface LocalStoreData {
  reports: Array<NetworkReportRecord & { fingerprintHash: string }>;
  measurements: NetworkMeasurementRecord[];
  analyses: DiagnosisRecord[];
}

declare global {
  var _mongoClientPromise: Promise<MongoClient> | undefined;
  var _mongoIndexesReady: boolean | undefined;
}

function getDataDir(): string {
  const custom = process.env.SIGNALSENSE_DATA_DIR?.trim();
  return custom ? path.resolve(custom) : path.join(process.cwd(), ".data");
}

function getDataFile(): string {
  return path.join(getDataDir(), "signalsense-store.json");
}

function isMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim().length > 0);
}

function isLocalFallbackAllowed(): boolean {
  return process.env.ALLOW_LOCAL_STORAGE_FALLBACK !== "false";
}

export function getStorageStatus(): {
  mode: StorageMode;
  configured: boolean;
  label: string;
} {
  if (isMongoConfigured()) {
    return {
      mode: "mongodb",
      configured: true,
      label: "MongoDB Atlas",
    };
  }
  if (isLocalFallbackAllowed()) {
    return {
      mode: "local-fallback",
      configured: false,
      label: "Local Dev Storage (MONGODB_URI not configured)",
    };
  }
  return {
    mode: "unconfigured",
    configured: false,
    label: "Database Unconfigured",
  };
}

async function getMongoDb(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not configured.");
  }

  if (!globalThis._mongoClientPromise) {
    const client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
    });
    globalThis._mongoClientPromise = client.connect().catch((err) => {
      globalThis._mongoClientPromise = undefined;
      throw err;
    });
  }

  const client = await globalThis._mongoClientPromise;
  const dbName = process.env.MONGODB_DB_NAME?.trim() || "signalsense";
  const db = client.db(dbName);

  if (!globalThis._mongoIndexesReady) {
    globalThis._mongoIndexesReady = true;
    await Promise.all([
      db.collection("network_reports").createIndexes([
        { key: { createdAt: -1 } },
        { key: { operator: 1, district: 1, area: 1 } },
        { key: { issueCategory: 1 } },
        { key: { fingerprintHash: 1, createdAt: -1 } },
      ]),
      db.collection("network_measurements").createIndexes([
        { key: { createdAt: -1 } },
        { key: { id: 1 }, unique: true },
      ]),
      db.collection("ai_analyses").createIndexes([
        { key: { createdAt: -1 } },
        { key: { id: 1 }, unique: true },
      ]),
    ]).catch((err) => {
      globalThis._mongoIndexesReady = false;
      console.error("Failed to create MongoDB indexes:", err);
    });
  }

  return db;
}

async function readLocalStore(): Promise<LocalStoreData> {
  try {
    const raw = await fs.readFile(getDataFile(), "utf-8");
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("Local data store must contain a JSON object.");
    }
    const data = parsed as Partial<LocalStoreData>;
    for (const key of ["reports", "measurements", "analyses"] as const) {
      if (data[key] !== undefined && !Array.isArray(data[key])) {
        throw new Error(`Local data store field "${key}" must be an array.`);
      }
    }
    return {
      reports: data.reports ?? [],
      measurements: data.measurements ?? [],
      analyses: data.analyses ?? [],
    };
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && err.code === "ENOENT") {
      return { reports: [], measurements: [], analyses: [] };
    }
    throw new Error("Unable to read the local data store.", { cause: err });
  }
}

async function writeLocalStore(data: LocalStoreData): Promise<void> {
  await fs.mkdir(getDataDir(), { recursive: true });
  await fs.writeFile(getDataFile(), JSON.stringify(data, null, 2), "utf-8");
}

export function buildReportFingerprint(report: ReportSubmission): string {
  const normalized = [
    report.operator.toLowerCase().trim(),
    report.district.toLowerCase().trim(),
    report.area.toLowerCase().trim(),
    report.networkType,
    report.issueCategory,
    report.description.toLowerCase().replace(/\s+/g, " ").trim(),
  ].join("|");
  return createHash("sha256").update(normalized).digest("hex");
}

export async function saveMeasurement(
  payload: MeasurementPayload
): Promise<{ record: NetworkMeasurementRecord; storageMode: StorageMode }> {
  const record: NetworkMeasurementRecord = {
    ...payload,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
  };

  if (isMongoConfigured()) {
    const db = await getMongoDb();
    await db.collection("network_measurements").insertOne({ ...record });
    return { record, storageMode: "mongodb" };
  }

  if (!isLocalFallbackAllowed()) {
    throw new Error("Database is not configured. Set MONGODB_URI in environment variables.");
  }

  const store = await readLocalStore();
  store.measurements.unshift(record);
  store.measurements = store.measurements.slice(0, 500);
  await writeLocalStore(store);
  return { record, storageMode: "local-fallback" };
}

export async function getMeasurementById(
  id: string
): Promise<NetworkMeasurementRecord | null> {
  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const doc = await db
      .collection<NetworkMeasurementRecord>("network_measurements")
      .findOne({ id }, { projection: { _id: 0 } });
    return doc ?? null;
  }

  if (!isLocalFallbackAllowed()) return null;
  const store = await readLocalStore();
  return store.measurements.find((m) => m.id === id) ?? null;
}

export async function saveReport(
  payload: ReportSubmission
): Promise<{
  record: NetworkReportRecord;
  duplicate: boolean;
  storageMode: StorageMode;
}> {
  const fingerprintHash = buildReportFingerprint(payload);
  const duplicateWindowCutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();

  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const existing = await db
      .collection<NetworkReportRecord & { fingerprintHash: string }>("network_reports")
      .findOne(
        {
          fingerprintHash,
          createdAt: { $gte: duplicateWindowCutoff },
        },
        { projection: { _id: 0, fingerprintHash: 0 } }
      );

    if (existing) {
      return { record: existing, duplicate: true, storageMode: "mongodb" };
    }

    const record: NetworkReportRecord = {
      ...payload,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
    };
    await db.collection("network_reports").insertOne({ ...record, fingerprintHash });
    return { record, duplicate: false, storageMode: "mongodb" };
  }

  if (!isLocalFallbackAllowed()) {
    throw new Error("Database is not configured. Set MONGODB_URI in environment variables.");
  }

  const store = await readLocalStore();
  const existing = store.reports.find(
    (r) => r.fingerprintHash === fingerprintHash && r.createdAt >= duplicateWindowCutoff
  );
  if (existing) {
    const { fingerprintHash: _omit, ...clean } = existing;
    void _omit;
    return { record: clean, duplicate: true, storageMode: "local-fallback" };
  }

  const record: NetworkReportRecord = {
    ...payload,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
  };
  store.reports.unshift({ ...record, fingerprintHash });
  store.reports = store.reports.slice(0, 1000);
  await writeLocalStore(store);
  return { record, duplicate: false, storageMode: "local-fallback" };
}

export interface ReportFilter {
  operator?: string;
  district?: string;
  area?: string;
  networkType?: string;
  issueCategory?: string;
  limit?: number;
}

export async function listReports(
  filter: ReportFilter = {}
): Promise<{ reports: NetworkReportRecord[]; storageMode: StorageMode }> {
  const limit = Math.min(Math.max(filter.limit ?? 50, 1), 200);

  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const query: Record<string, unknown> = {};
    if (filter.operator) query.operator = new RegExp(`^${escapeRegex(filter.operator)}$`, "i");
    if (filter.district) query.district = new RegExp(escapeRegex(filter.district), "i");
    if (filter.area) query.area = new RegExp(escapeRegex(filter.area), "i");
    if (filter.networkType) query.networkType = filter.networkType;
    if (filter.issueCategory) query.issueCategory = filter.issueCategory;

    const docs = await db
      .collection<NetworkReportRecord>("network_reports")
      .find(query, { projection: { _id: 0, fingerprintHash: 0 } })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();

    return { reports: docs, storageMode: "mongodb" };
  }

  if (!isLocalFallbackAllowed()) {
    throw new Error("Database is not configured. Set MONGODB_URI in environment variables.");
  }

  const store = await readLocalStore();
  const filtered = store.reports
    .filter((r) => {
      if (filter.operator && r.operator.toLowerCase() !== filter.operator.toLowerCase()) return false;
      if (filter.district && !r.district.toLowerCase().includes(filter.district.toLowerCase()))
        return false;
      if (filter.area && !r.area.toLowerCase().includes(filter.area.toLowerCase())) return false;
      if (filter.networkType && r.networkType !== filter.networkType) return false;
      if (filter.issueCategory && r.issueCategory !== filter.issueCategory) return false;
      return true;
    })
    .slice(0, limit)
    .map(({ fingerprintHash: _omit, ...rest }) => {
      void _omit;
      return rest;
    });

  return { reports: filtered, storageMode: "local-fallback" };
}

export async function getReportCounts(
  filter: Omit<ReportFilter, "limit"> = {}
): Promise<{
  totalMatchedReports: number;
  mappedCount: number;
  unmappedCount: number;
}> {
  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const baseQuery: Record<string, unknown> = {};
    if (filter.operator) baseQuery.operator = new RegExp(`^${escapeRegex(filter.operator)}$`, "i");
    if (filter.district) baseQuery.district = new RegExp(escapeRegex(filter.district), "i");
    if (filter.area) baseQuery.area = new RegExp(escapeRegex(filter.area), "i");
    if (filter.networkType) baseQuery.networkType = filter.networkType;
    if (filter.issueCategory) baseQuery.issueCategory = filter.issueCategory;

    const mappedQuery: Record<string, unknown> = {
      ...baseQuery,
      latitude: { $type: "number", $gte: -90, $lte: 90 },
      longitude: { $type: "number", $gte: -180, $lte: 180 },
    };

    const [totalMatchedReports, mappedCount] = await Promise.all([
      db.collection("network_reports").countDocuments(baseQuery),
      db.collection("network_reports").countDocuments(mappedQuery),
    ]);

    return {
      totalMatchedReports,
      mappedCount,
      unmappedCount: Math.max(0, totalMatchedReports - mappedCount),
    };
  }

  if (!isLocalFallbackAllowed()) {
    throw new Error("Database is not configured. Set MONGODB_URI in environment variables.");
  }

  const store = await readLocalStore();
  let totalMatchedReports = 0;
  let mappedCount = 0;

  for (const r of store.reports) {
    if (filter.operator && r.operator.toLowerCase() !== filter.operator.toLowerCase()) continue;
    if (filter.district && !r.district.toLowerCase().includes(filter.district.toLowerCase()))
      continue;
    if (filter.area && !r.area.toLowerCase().includes(filter.area.toLowerCase())) continue;
    if (filter.networkType && r.networkType !== filter.networkType) continue;
    if (filter.issueCategory && r.issueCategory !== filter.issueCategory) continue;

    totalMatchedReports += 1;
    if (
      typeof r.latitude === "number" &&
      typeof r.longitude === "number" &&
      Number.isFinite(r.latitude) &&
      Number.isFinite(r.longitude) &&
      r.latitude >= -90 &&
      r.latitude <= 90 &&
      r.longitude >= -180 &&
      r.longitude <= 180
    ) {
      mappedCount += 1;
    }
  }

  return {
    totalMatchedReports,
    mappedCount,
    unmappedCount: Math.max(0, totalMatchedReports - mappedCount),
  };
}

export async function getReportById(id: string): Promise<NetworkReportRecord | null> {
  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const doc = await db
      .collection<NetworkReportRecord>("network_reports")
      .findOne({ id }, { projection: { _id: 0, fingerprintHash: 0 } });
    return doc ?? null;
  }
  if (!isLocalFallbackAllowed()) return null;
  const store = await readLocalStore();
  const found = store.reports.find((r) => r.id === id);
  if (!found) return null;
  const { fingerprintHash: _omit, ...rest } = found;
  void _omit;
  return rest;
}

export async function saveDiagnosis(
  record: DiagnosisRecord
): Promise<{ record: DiagnosisRecord; storageMode: StorageMode }> {
  if (isMongoConfigured()) {
    const db = await getMongoDb();
    await db.collection("ai_analyses").insertOne({ ...record });
    return { record, storageMode: "mongodb" };
  }

  if (!isLocalFallbackAllowed()) {
    throw new Error("Database is not configured. Set MONGODB_URI in environment variables.");
  }

  const store = await readLocalStore();
  store.analyses.unshift(record);
  store.analyses = store.analyses.slice(0, 300);
  await writeLocalStore(store);
  return { record, storageMode: "local-fallback" };
}

export async function getHistoryData(limit = 30): Promise<{
  measurements: NetworkMeasurementRecord[];
  reports: NetworkReportRecord[];
  analyses: DiagnosisRecord[];
  storageMode: StorageMode;
}> {
  const safeLimit = Math.min(Math.max(limit, 1), 100);

  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const [measurements, reports, analyses] = await Promise.all([
      db
        .collection<NetworkMeasurementRecord>("network_measurements")
        .find({}, { projection: { _id: 0 } })
        .sort({ createdAt: -1 })
        .limit(safeLimit)
        .toArray(),
      db
        .collection<NetworkReportRecord>("network_reports")
        .find({}, { projection: { _id: 0, fingerprintHash: 0 } })
        .sort({ createdAt: -1 })
        .limit(safeLimit)
        .toArray(),
      db
        .collection<DiagnosisRecord>("ai_analyses")
        .find({}, { projection: { _id: 0 } })
        .sort({ createdAt: -1 })
        .limit(safeLimit)
        .toArray(),
    ]);
    return { measurements, reports, analyses, storageMode: "mongodb" };
  }

  if (!isLocalFallbackAllowed()) {
    throw new Error("Database is not configured. Set MONGODB_URI in environment variables.");
  }

  const store = await readLocalStore();
  return {
    measurements: store.measurements.slice(0, safeLimit),
    reports: store.reports.slice(0, safeLimit).map(({ fingerprintHash: _omit, ...rest }) => {
      void _omit;
      return rest;
    }),
    analyses: store.analyses.slice(0, safeLimit),
    storageMode: "local-fallback",
  };
}

export interface InsightsData {
  storageMode: StorageMode;
  totalReports: number;
  totalMeasurements: number;
  totalAnalyses: number;
  averageDownloadMbps: number | null;
  averageUploadMbps: number | null;
  averageLatencyMs: number | null;
  mostReportedProblems: Array<{ label: string; count: number }>;
  operatorDistribution: Array<{ label: string; count: number }>;
  areaDistribution: Array<{ area: string; district: string; count: number }>;
  networkTypeDistribution: Array<{ label: string; count: number }>;
  environmentDistribution: Array<{ label: string; count: number }>;
  dailyReportTrend: Array<{ date: string; count: number }>;
  recentReports: NetworkReportRecord[];
}

export async function getInsightsData(filter: {
  operator?: string;
  networkType?: string;
  issueCategory?: string;
} = {}): Promise<InsightsData> {
  const { reports, storageMode } = await listReports({
    operator: filter.operator,
    networkType: filter.networkType,
    issueCategory: filter.issueCategory,
    limit: 200,
  });

  let measurements: NetworkMeasurementRecord[] = [];
  let totalAnalyses = 0;

  if (isMongoConfigured()) {
    const db = await getMongoDb();
    [measurements, totalAnalyses] = await Promise.all([
      db
        .collection<NetworkMeasurementRecord>("network_measurements")
        .find({}, { projection: { _id: 0 } })
        .sort({ createdAt: -1 })
        .limit(200)
        .toArray(),
      db.collection("ai_analyses").countDocuments(),
    ]);
  } else if (isLocalFallbackAllowed()) {
    const store = await readLocalStore();
    measurements = store.measurements;
    totalAnalyses = store.analyses.length;
  }

  const countBy = (items: string[]) => {
    const map = new Map<string, number>();
    for (const item of items) {
      map.set(item, (map.get(item) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);
  };

  const areaMap = new Map<string, { area: string; district: string; count: number }>();
  for (const r of reports) {
    const key = `${r.district.toLowerCase()}::${r.area.toLowerCase()}`;
    const existing = areaMap.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      areaMap.set(key, { area: r.area, district: r.district, count: 1 });
    }
  }
  const areaDistribution = Array.from(areaMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const trendMap = new Map<string, number>();
  for (const r of reports) {
    const dateKey = r.createdAt.slice(0, 10);
    trendMap.set(dateKey, (trendMap.get(dateKey) ?? 0) + 1);
  }
  const dailyReportTrend = Array.from(trendMap.entries())
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14);

  const avg = (values: number[]) =>
    values.length > 0
      ? Math.round((values.reduce((acc, v) => acc + v, 0) / values.length) * 100) / 100
      : null;

  return {
    storageMode,
    totalReports: reports.length,
    totalMeasurements: measurements.length,
    totalAnalyses,
    averageDownloadMbps: avg(measurements.map((m) => m.downloadMbps)),
    averageUploadMbps: avg(measurements.map((m) => m.uploadMbps)),
    averageLatencyMs: avg(measurements.map((m) => m.latencyMs)),
    mostReportedProblems: countBy(reports.map((r) => r.issueCategory)),
    operatorDistribution: countBy(reports.map((r) => r.operator)),
    areaDistribution,
    networkTypeDistribution: countBy(reports.map((r) => r.networkType)),
    environmentDistribution: countBy(reports.map((r) => r.environment)),
    dailyReportTrend,
    recentReports: reports.slice(0, 12),
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
