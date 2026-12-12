import { prisma } from "@/lib/prisma";
import { getAllowedMenusForRole, getStoredAccessLevels } from "@/lib/accessLevelsStore";
import {
  DEFAULT_BACKHAUL_OPTIONS,
  classifyBackhaulServiceCategory,
  extractServiceBandwidthMbps,
  formatBandwidthMbps,
  isTelkomOrMetronexiaInfra,
  parseOptionsSettingList,
  type BackhaulServiceCategory,
} from "@/lib/ticketUtils";

export const BACKHAUL_TELKOM_SETTING_KEY = "backhaul_options";
export const BACKHAUL_CAPACITY_CONFIG_KEY = "backhaul_capacity_config_v1";

export type BackhaulUtilizationAlertStatus =
  | "unconfigured"
  | "normal"
  | "warning"
  | "critical";

export interface BackhaulGlobalCapacityConfig {
  /** Kapasitas total Backhaul Telkom (Mbps). 0 = mengikuti jumlah kapasitas per-backhaul atau belum diatur. */
  totalCapacityMbps: number;
  /** Ambang batas minimum utilisasi (%) untuk memicu notif warning (default: 80). */
  warningThresholdPct: number;
  /** Ambang batas utilisasi kritis (%) (default: 95). */
  criticalThresholdPct: number;
  notes?: string;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export interface BackhaulItemCapacityConfig {
  capacityMbps: number;
  warningThresholdPct?: number;
  notes?: string;
}

export interface StoredBackhaulCapacityConfig {
  global: BackhaulGlobalCapacityConfig;
  items: Record<string, BackhaulItemCapacityConfig>;
}

export interface BackhaulSiteSummaryBase {
  id: string;
  site_id: string;
  kategori_layanan: string;
  sub_layanan: string | null;
  serviceCategory: BackhaulServiceCategory;
  serviceLabel: string;
  nama_display: string;
  nama_pic: string;
  kontak_pic: string | null;
  alamat_instalasi: string | null;
  server: string | null;
  infrastruktur: string | null;
  media_koneksi: string | null;
  backhaul: string | null;
  sid: string | null;
  ao: string | null;
  nomor_order: string | null;
  ip_public: string | null;
  ip_private: string | null;
  vlan: number | null;
  bandwidthLabel: string;
  bandwidthMbps: number;
  status_layanan: string;
  waktu_go_live: string | null;
}

export type BackhaulSiteRef = BackhaulSiteSummaryBase;

export interface BackhaulBandwidthBreakdown {
  popSiteMbps: number;
  popSiteCount: number;
  localLoopMbps: number;
  localLoopCount: number;
  enterpriseDedicatedMbps: number;
  enterpriseDedicatedCount: number;
  totalUsedMbps: number;
  activeSiteCount: number;
  pendingOrderMbps: number;
  pendingOrderCount: number;
}

export interface BackhaulTelkomItemSummary {
  name: string;
  isConfigured: boolean;
  siteCount: number;
  activeSiteCount: number;
  orderCount: number;
  pendingOrderCount: number;
  capacityMbps: number;
  warningThresholdPct: number;
  notes?: string;
  utilizationPct: number | null;
  remainingMbps: number | null;
  alertStatus: BackhaulUtilizationAlertStatus;
  bandwidth: BackhaulBandwidthBreakdown;
  sites: BackhaulSiteRef[];
}

export interface BackhaulCapacityAlert {
  id: string;
  scope: "global" | "item";
  targetKey: string;
  title: string;
  severity: "warning" | "critical";
  usedMbps: number;
  capacityMbps: number;
  utilizationPct: number;
  thresholdPct: number;
  timestamp: string;
}

export interface BackhaulServiceAllocationItem extends BackhaulSiteSummaryBase {
  isTelkomOrMetronexia: boolean;
  updated_at: string;
}

export interface BackhaulTelkomOverview {
  options: string[];
  globalConfig: BackhaulGlobalCapacityConfig;
  effectiveTotalCapacityMbps: number;
  totalCapacitySource: "explicit_global" | "sum_per_backhaul" | "unset";
  totalUtilizationPct: number | null;
  totalRemainingMbps: number | null;
  totalAlertStatus: BackhaulUtilizationAlertStatus;
  totalBandwidth: BackhaulBandwidthBreakdown;
  unassignedTelkomBandwidth: BackhaulBandwidthBreakdown;
  items: BackhaulTelkomItemSummary[];
  alerts: BackhaulCapacityAlert[];
  serviceAllocations: BackhaulServiceAllocationItem[];
  summary: {
    totalConfigured: number;
    totalSitesLinked: number;
    totalActiveSitesLinked: number;
    totalOrdersLinked: number;
    totalAlertsCount: number;
  };
}

export const DEFAULT_BACKHAUL_GLOBAL_CONFIG: BackhaulGlobalCapacityConfig = {
  totalCapacityMbps: 0,
  warningThresholdPct: 80,
  criticalThresholdPct: 95,
  notes: "",
  updatedAt: null,
  updatedBy: null,
};

function clampPct(val: unknown, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(100, Math.max(1, Math.round(num * 10) / 10));
}

function sanitizeMbps(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100) / 100;
}

export function normalizeBackhaulOptionsList(list: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of list) {
    const clean = typeof item === "string" ? item.trim() : "";
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
  }
  return result;
}

export function parseStoredCapacityConfig(
  rawJson: string | null | undefined
): StoredBackhaulCapacityConfig {
  if (!rawJson) {
    return {
      global: { ...DEFAULT_BACKHAUL_GLOBAL_CONFIG },
      items: {},
    };
  }

  try {
    const parsed = JSON.parse(rawJson) as {
      global?: Record<string, unknown>;
      items?: Record<string, Record<string, unknown>>;
    };
    const warn = clampPct(parsed?.global?.warningThresholdPct, 80);
    const crit = Math.max(warn, clampPct(parsed?.global?.criticalThresholdPct, 95));
    const global: BackhaulGlobalCapacityConfig = {
      totalCapacityMbps: sanitizeMbps(parsed?.global?.totalCapacityMbps),
      warningThresholdPct: warn,
      criticalThresholdPct: crit,
      notes: typeof parsed?.global?.notes === "string" ? parsed.global.notes.trim() : "",
      updatedAt: typeof parsed?.global?.updatedAt === "string" ? parsed.global.updatedAt : null,
      updatedBy: typeof parsed?.global?.updatedBy === "string" ? parsed.global.updatedBy : null,
    };

    const items: Record<string, BackhaulItemCapacityConfig> = {};
    if (parsed?.items && typeof parsed.items === "object") {
      for (const [key, entry] of Object.entries(parsed.items)) {
        const cleanKey = key.trim();
        if (!cleanKey || !entry || typeof entry !== "object") continue;
        const itemWarn =
          entry.warningThresholdPct !== undefined &&
          entry.warningThresholdPct !== null &&
          String(entry.warningThresholdPct).trim() !== ""
            ? clampPct(entry.warningThresholdPct, warn)
            : undefined;
        items[cleanKey] = {
          capacityMbps: sanitizeMbps(entry.capacityMbps),
          warningThresholdPct: itemWarn,
          notes: typeof entry.notes === "string" ? entry.notes.trim() : "",
        };
      }
    }

    return { global, items };
  } catch {
    return {
      global: { ...DEFAULT_BACKHAUL_GLOBAL_CONFIG },
      items: {},
    };
  }
}

export function evaluateCapacityAlertStatus(
  usedMbps: number,
  capacityMbps: number,
  warningThresholdPct: number,
  criticalThresholdPct: number
): {
  utilizationPct: number | null;
  remainingMbps: number | null;
  alertStatus: BackhaulUtilizationAlertStatus;
} {
  if (!Number.isFinite(capacityMbps) || capacityMbps <= 0) {
    return {
      utilizationPct: null,
      remainingMbps: null,
      alertStatus: "unconfigured",
    };
  }

  const pct = Math.round((usedMbps / capacityMbps) * 1000) / 10;
  const remaining = Math.round((capacityMbps - usedMbps) * 100) / 100;
  const warn = Math.min(100, Math.max(1, warningThresholdPct || 80));
  const crit = Math.max(warn, Math.min(100, criticalThresholdPct || 95));

  let alertStatus: BackhaulUtilizationAlertStatus = "normal";
  if (pct >= crit || pct >= 100) {
    alertStatus = "critical";
  } else if (pct >= warn) {
    alertStatus = "warning";
  }

  return {
    utilizationPct: pct,
    remainingMbps: remaining,
    alertStatus,
  };
}

function createEmptyBandwidthBreakdown(): BackhaulBandwidthBreakdown {
  return {
    popSiteMbps: 0,
    popSiteCount: 0,
    localLoopMbps: 0,
    localLoopCount: 0,
    enterpriseDedicatedMbps: 0,
    enterpriseDedicatedCount: 0,
    totalUsedMbps: 0,
    activeSiteCount: 0,
    pendingOrderMbps: 0,
    pendingOrderCount: 0,
  };
}

function addBandwidthToBreakdown(
  target: BackhaulBandwidthBreakdown,
  category: BackhaulServiceCategory,
  mbps: number,
  countActive = true
): void {
  const cleanMbps = Number.isFinite(mbps) && mbps > 0 ? mbps : 0;
  if (category === "pop_site") {
    target.popSiteMbps = Math.round((target.popSiteMbps + cleanMbps) * 100) / 100;
    if (countActive) target.popSiteCount += 1;
  } else if (category === "localloop") {
    target.localLoopMbps = Math.round((target.localLoopMbps + cleanMbps) * 100) / 100;
    if (countActive) target.localLoopCount += 1;
  } else if (category === "enterprise_dedicated") {
    target.enterpriseDedicatedMbps =
      Math.round((target.enterpriseDedicatedMbps + cleanMbps) * 100) / 100;
    if (countActive) target.enterpriseDedicatedCount += 1;
  }
  target.totalUsedMbps =
    Math.round(
      (target.popSiteMbps + target.localLoopMbps + target.enterpriseDedicatedMbps) * 100
    ) / 100;
  if (countActive) {
    target.activeSiteCount =
      target.popSiteCount + target.localLoopCount + target.enterpriseDedicatedCount;
  }
}

export interface SiteRecordForBackhaul {
  id: string;
  site_id: string;
  kategori_layanan: string;
  sub_layanan: string | null;
  nama_pic: string;
  kontak_pic?: string | null;
  nama_perusahaan: string | null;
  alamat_instalasi?: string | null;
  ip_public?: string | null;
  ip_private?: string | null;
  vlan?: number | null;
  server: string | null;
  infrastruktur: string | null;
  media_koneksi: string | null;
  layanan_dedicated: string | null;
  kapasitas_layanan: string | null;
  backhaul: string | null;
  sid: string | null;
  ao?: string | null;
  nomor_order?: string | null;
  status_layanan: string;
  waktu_go_live?: Date | string | null;
  updated_at: Date | string;
}

function formatCategoryLabel(
  category: BackhaulServiceCategory,
  fallbackKategori: string
): string {
  if (category === "localloop") return "LocalLoop";
  if (category === "enterprise_dedicated") return "Enterprise Dedicated";
  if (category === "pop_site") return "POP Site";
  return fallbackKategori || "Lainnya";
}

function formatPicContacts(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      const joined = parsed
        .map((x) => (typeof x === "string" ? x.trim() : String(x || "").trim()))
        .filter(Boolean)
        .join(", ");
      return joined || null;
    }
  } catch {
    // Bukan JSON array: kembalikan string apa adanya
  }
  return trimmed;
}

function toIsoOrNull(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val.toISOString();
  const str = String(val).trim();
  return str || null;
}

export interface OrderRecordForBackhaul {
  id: string;
  kategori_layanan: string;
  sub_layanan: string | null;
  layanan_dedicated: string | null;
  kapasitas_layanan: string | null;
  backhaul: string | null;
  status: string;
  updated_at?: Date | string | null;
  created_at?: Date | string | null;
}

/**
 * Menghitung ringkasan kapasitas total, utilisasi POP Site / LocalLoop / Enterprise Dedicated,
 * serta status notifikasi warning/critical secara deterministik (dapat di-unit test langsung).
 */
export function buildBackhaulTelkomOverviewData(input: {
  options: string[];
  capacityConfig: StoredBackhaulCapacityConfig;
  sites: SiteRecordForBackhaul[];
  orders: OrderRecordForBackhaul[];
}): BackhaulTelkomOverview {
  const { options, capacityConfig, sites, orders } = input;
  const globalConfig = capacityConfig.global;

  const itemMap = new Map<string, BackhaulTelkomItemSummary>();
  const ensureItem = (name: string, isConfigured: boolean): BackhaulTelkomItemSummary => {
    const existing = itemMap.get(name);
    if (existing) return existing;
    const itemCfg = capacityConfig.items[name];
    const itemWarn = itemCfg?.warningThresholdPct ?? globalConfig.warningThresholdPct;
    const created: BackhaulTelkomItemSummary = {
      name,
      isConfigured,
      siteCount: 0,
      activeSiteCount: 0,
      orderCount: 0,
      pendingOrderCount: 0,
      capacityMbps: itemCfg?.capacityMbps || 0,
      warningThresholdPct: itemWarn,
      notes: itemCfg?.notes || "",
      utilizationPct: null,
      remainingMbps: null,
      alertStatus: "unconfigured",
      bandwidth: createEmptyBandwidthBreakdown(),
      sites: [],
    };
    itemMap.set(name, created);
    return created;
  };

  for (const name of options) {
    ensureItem(name, true);
  }

  const totalBandwidth = createEmptyBandwidthBreakdown();
  const unassignedTelkomBandwidth = createEmptyBandwidthBreakdown();
  const serviceAllocations: BackhaulServiceAllocationItem[] = [];

  let totalSitesLinked = 0;
  let totalActiveSitesLinked = 0;
  let latestSiteTs = 0;

  for (const site of sites) {
    const category = classifyBackhaulServiceCategory(
      site.kategori_layanan,
      site.sub_layanan
    );
    const { label: bwLabel, mbps: bwMbps } = extractServiceBandwidthMbps(site);
    const cleanBackhaul = site.backhaul?.trim() || null;
    const isTelkomInfra =
      isTelkomOrMetronexiaInfra(site.infrastruktur) ||
      Boolean(site.media_koneksi?.toLowerCase().includes("metronexia")) ||
      Boolean(site.media_koneksi?.toLowerCase().includes("telkom"));

    const categoryLabel = formatCategoryLabel(category, site.kategori_layanan);
    const siteSummary: BackhaulSiteSummaryBase = {
      id: site.id,
      site_id: site.site_id,
      kategori_layanan: site.kategori_layanan,
      sub_layanan: site.sub_layanan,
      serviceCategory: category,
      serviceLabel: categoryLabel,
      nama_display: site.nama_perusahaan || site.nama_pic,
      nama_pic: site.nama_pic,
      kontak_pic: formatPicContacts(site.kontak_pic),
      alamat_instalasi: site.alamat_instalasi?.trim() || null,
      server: site.server,
      infrastruktur: site.infrastruktur,
      media_koneksi: site.media_koneksi,
      backhaul: cleanBackhaul,
      sid: site.sid,
      ao: site.ao?.trim() || null,
      nomor_order: site.nomor_order?.trim() || null,
      ip_public: site.ip_public?.trim() || null,
      ip_private: site.ip_private?.trim() || null,
      vlan: typeof site.vlan === "number" ? site.vlan : null,
      bandwidthLabel: bwLabel,
      bandwidthMbps: bwMbps,
      status_layanan: site.status_layanan,
      waktu_go_live: toIsoOrNull(site.waktu_go_live),
    };

    if (category !== "other") {
      const updatedIso =
        site.updated_at instanceof Date
          ? site.updated_at.toISOString()
          : String(site.updated_at || new Date().toISOString());

      serviceAllocations.push({
        ...siteSummary,
        isTelkomOrMetronexia: isTelkomInfra,
        updated_at: updatedIso,
      });
    }

    const isActive = site.status_layanan === "Active";
    const siteTimeMs = new Date(site.updated_at || 0).getTime();
    if (Number.isFinite(siteTimeMs) && siteTimeMs > latestSiteTs) {
      latestSiteTs = siteTimeMs;
    }

    if (cleanBackhaul) {
      totalSitesLinked += 1;
      if (isActive) totalActiveSitesLinked += 1;

      const entry = ensureItem(cleanBackhaul, false);
      entry.siteCount += 1;
      if (isActive) {
        entry.activeSiteCount += 1;
        addBandwidthToBreakdown(entry.bandwidth, category, bwMbps, true);
        addBandwidthToBreakdown(totalBandwidth, category, bwMbps, true);
      }

      entry.sites.push(siteSummary);
    } else if (isActive && isTelkomInfra && category !== "other") {
      // Site Metronexia/Telkom aktif yang belum dipilihkan nama Backhaul-nya tetap dihitung pada pool total Backhaul Telkom
      addBandwidthToBreakdown(unassignedTelkomBandwidth, category, bwMbps, true);
      addBandwidthToBreakdown(totalBandwidth, category, bwMbps, true);
    }
  }

  let totalOrdersLinked = 0;
  for (const order of orders) {
    const cleanBackhaul = order.backhaul?.trim();
    if (!cleanBackhaul) continue;
    totalOrdersLinked += 1;

    const entry = ensureItem(cleanBackhaul, false);
    entry.orderCount += 1;
    const isPending = order.status !== "Completed" && order.status !== "Terminated" && order.status !== "Cancelled";
    if (isPending) {
      entry.pendingOrderCount += 1;
      const { mbps } = extractServiceBandwidthMbps(order);
      if (mbps > 0) {
        entry.bandwidth.pendingOrderCount += 1;
        entry.bandwidth.pendingOrderMbps =
          Math.round((entry.bandwidth.pendingOrderMbps + mbps) * 100) / 100;
        totalBandwidth.pendingOrderCount += 1;
        totalBandwidth.pendingOrderMbps =
          Math.round((totalBandwidth.pendingOrderMbps + mbps) * 100) / 100;
      }
    }
  }

  const itemsList = Array.from(itemMap.values());
  const alerts: BackhaulCapacityAlert[] = [];
  const defaultAlertTs =
    globalConfig.updatedAt ||
    (latestSiteTs > 0 ? new Date(latestSiteTs).toISOString() : new Date().toISOString());

  let sumPerBackhaulCapacityMbps = 0;
  for (const item of itemsList) {
    if (item.capacityMbps > 0) {
      sumPerBackhaulCapacityMbps += item.capacityMbps;
    }
    const evalItem = evaluateCapacityAlertStatus(
      item.bandwidth.totalUsedMbps,
      item.capacityMbps,
      item.warningThresholdPct,
      globalConfig.criticalThresholdPct
    );
    item.utilizationPct = evalItem.utilizationPct;
    item.remainingMbps = evalItem.remainingMbps;
    item.alertStatus = evalItem.alertStatus;

    if (
      (evalItem.alertStatus === "warning" || evalItem.alertStatus === "critical") &&
      evalItem.utilizationPct !== null
    ) {
      alerts.push({
        id: `item:${item.name}:${evalItem.alertStatus}`,
        scope: "item",
        targetKey: item.name,
        title: `Backhaul ${item.name}`,
        severity: evalItem.alertStatus,
        usedMbps: item.bandwidth.totalUsedMbps,
        capacityMbps: item.capacityMbps,
        utilizationPct: evalItem.utilizationPct,
        thresholdPct: item.warningThresholdPct,
        timestamp: defaultAlertTs,
      });
    }
  }

  const effectiveTotalCapacityMbps =
    globalConfig.totalCapacityMbps > 0
      ? globalConfig.totalCapacityMbps
      : sumPerBackhaulCapacityMbps > 0
      ? sumPerBackhaulCapacityMbps
      : 0;
  const totalCapacitySource =
    globalConfig.totalCapacityMbps > 0
      ? "explicit_global"
      : sumPerBackhaulCapacityMbps > 0
      ? "sum_per_backhaul"
      : "unset";

  const evalTotal = evaluateCapacityAlertStatus(
    totalBandwidth.totalUsedMbps,
    effectiveTotalCapacityMbps,
    globalConfig.warningThresholdPct,
    globalConfig.criticalThresholdPct
  );

  if (
    (evalTotal.alertStatus === "warning" || evalTotal.alertStatus === "critical") &&
    evalTotal.utilizationPct !== null
  ) {
    alerts.unshift({
      id: `global:total:${evalTotal.alertStatus}`,
      scope: "global",
      targetKey: "total",
      title: "Total Kapasitas Backhaul Telkom",
      severity: evalTotal.alertStatus,
      usedMbps: totalBandwidth.totalUsedMbps,
      capacityMbps: effectiveTotalCapacityMbps,
      utilizationPct: evalTotal.utilizationPct,
      thresholdPct: globalConfig.warningThresholdPct,
      timestamp: defaultAlertTs,
    });
  }

  // Sort service allocations cleanly: Active Metronexia/Telkom or backhaul-assigned first
  serviceAllocations.sort((a, b) => {
    const score = (x: BackhaulServiceAllocationItem) =>
      (x.status_layanan === "Active" ? 0 : 10) +
      (x.backhaul ? 0 : 2) +
      (x.isTelkomOrMetronexia ? 0 : 4);
    const diff = score(a) - score(b);
    if (diff !== 0) return diff;
    return a.site_id.localeCompare(b.site_id);
  });

  return {
    options,
    globalConfig,
    effectiveTotalCapacityMbps,
    totalCapacitySource,
    totalUtilizationPct: evalTotal.utilizationPct,
    totalRemainingMbps: evalTotal.remainingMbps,
    totalAlertStatus: evalTotal.alertStatus,
    totalBandwidth,
    unassignedTelkomBandwidth,
    items: itemsList,
    alerts,
    serviceAllocations,
    summary: {
      totalConfigured: options.length,
      totalSitesLinked,
      totalActiveSitesLinked,
      totalOrdersLinked,
      totalAlertsCount: alerts.length,
    },
  };
}

export async function getBackhaulTelkomOptions(): Promise<string[]> {
  const row = await prisma.systemSetting.findUnique({
    where: { key: BACKHAUL_TELKOM_SETTING_KEY },
  });
  if (!row) {
    return [...DEFAULT_BACKHAUL_OPTIONS];
  }
  return parseOptionsSettingList(row.value, DEFAULT_BACKHAUL_OPTIONS);
}

export async function saveBackhaulTelkomOptions(options: string[]): Promise<string[]> {
  const cleaned = normalizeBackhaulOptionsList(options);
  await prisma.systemSetting.upsert({
    where: { key: BACKHAUL_TELKOM_SETTING_KEY },
    update: { value: JSON.stringify(cleaned) },
    create: { key: BACKHAUL_TELKOM_SETTING_KEY, value: JSON.stringify(cleaned) },
  });
  return cleaned;
}

export async function getBackhaulCapacityConfig(): Promise<StoredBackhaulCapacityConfig> {
  const row = await prisma.systemSetting.findUnique({
    where: { key: BACKHAUL_CAPACITY_CONFIG_KEY },
  });
  return parseStoredCapacityConfig(row?.value);
}

export async function saveBackhaulCapacityConfig(
  nextConfig: StoredBackhaulCapacityConfig
): Promise<StoredBackhaulCapacityConfig> {
  const normalized: StoredBackhaulCapacityConfig = {
    global: {
      totalCapacityMbps: sanitizeMbps(nextConfig.global.totalCapacityMbps),
      warningThresholdPct: clampPct(nextConfig.global.warningThresholdPct, 80),
      criticalThresholdPct: Math.max(
        clampPct(nextConfig.global.warningThresholdPct, 80),
        clampPct(nextConfig.global.criticalThresholdPct, 95)
      ),
      notes: typeof nextConfig.global.notes === "string" ? nextConfig.global.notes.trim() : "",
      updatedAt: new Date().toISOString(),
      updatedBy: nextConfig.global.updatedBy || null,
    },
    items: Object.fromEntries(
      Object.entries(nextConfig.items || {})
        .filter(([k]) => Boolean(k.trim()))
        .map(([k, v]) => [
          k.trim(),
          {
            capacityMbps: sanitizeMbps(v.capacityMbps),
            warningThresholdPct:
              v.warningThresholdPct !== undefined
                ? clampPct(v.warningThresholdPct, clampPct(nextConfig.global.warningThresholdPct, 80))
                : undefined,
            notes: typeof v.notes === "string" ? v.notes.trim() : "",
          },
        ])
    ),
  };

  await prisma.systemSetting.upsert({
    where: { key: BACKHAUL_CAPACITY_CONFIG_KEY },
    update: { value: JSON.stringify(normalized) },
    create: {
      key: BACKHAUL_CAPACITY_CONFIG_KEY,
      value: JSON.stringify(normalized),
    },
  });

  return normalized;
}

export async function canManageBackhaulTelkom(user: {
  role: string;
}): Promise<boolean> {
  if (user.role === "admin") return true;
  try {
    const levels = await getStoredAccessLevels();
    const allowed = getAllowedMenusForRole(levels.roles, user.role);
    return allowed.includes("backhaul_telkom");
  } catch {
    return false;
  }
}

export async function getBackhaulTelkomOverview(): Promise<BackhaulTelkomOverview> {
  const [options, capacityConfig, sites, orders] = await Promise.all([
    getBackhaulTelkomOptions(),
    getBackhaulCapacityConfig(),
    prisma.popSite.findMany({
      select: {
        id: true,
        site_id: true,
        kategori_layanan: true,
        sub_layanan: true,
        nama_pic: true,
        kontak_pic: true,
        nama_perusahaan: true,
        alamat_instalasi: true,
        ip_public: true,
        ip_private: true,
        vlan: true,
        server: true,
        infrastruktur: true,
        media_koneksi: true,
        layanan_dedicated: true,
        kapasitas_layanan: true,
        backhaul: true,
        sid: true,
        ao: true,
        nomor_order: true,
        status_layanan: true,
        waktu_go_live: true,
        updated_at: true,
      },
      orderBy: { site_id: "asc" },
    }),
    prisma.popSiteOrder.findMany({
      where: { backhaul: { not: null } },
      select: {
        id: true,
        kategori_layanan: true,
        sub_layanan: true,
        layanan_dedicated: true,
        kapasitas_layanan: true,
        backhaul: true,
        status: true,
        created_at: true,
      },
    }),
  ]);

  return buildBackhaulTelkomOverviewData({
    options,
    capacityConfig,
    sites,
    orders,
  });
}

export { formatBandwidthMbps };
