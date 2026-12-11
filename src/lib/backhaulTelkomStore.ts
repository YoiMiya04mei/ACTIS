import { prisma } from "@/lib/prisma";
import { getAllowedMenusForRole, getStoredAccessLevels } from "@/lib/accessLevelsStore";
import {
  DEFAULT_BACKHAUL_OPTIONS,
  parseOptionsSettingList,
} from "@/lib/ticketUtils";

export const BACKHAUL_TELKOM_SETTING_KEY = "backhaul_options";

export interface BackhaulSiteRef {
  id: string;
  site_id: string;
  kategori_layanan: string;
  nama_display: string;
  status_layanan: string;
  infrastruktur: string | null;
}

export interface BackhaulTelkomItemSummary {
  name: string;
  isConfigured: boolean;
  siteCount: number;
  activeSiteCount: number;
  orderCount: number;
  pendingOrderCount: number;
  sites: BackhaulSiteRef[];
}

export interface BackhaulTelkomOverview {
  options: string[];
  items: BackhaulTelkomItemSummary[];
  summary: {
    totalConfigured: number;
    totalSitesLinked: number;
    totalActiveSitesLinked: number;
    totalOrdersLinked: number;
  };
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
  const [options, sites, orders] = await Promise.all([
    getBackhaulTelkomOptions(),
    prisma.popSite.findMany({
      where: { backhaul: { not: null } },
      select: {
        id: true,
        site_id: true,
        kategori_layanan: true,
        backhaul: true,
        status_layanan: true,
        infrastruktur: true,
        nama_perusahaan: true,
        nama_pic: true,
      },
      orderBy: { site_id: "asc" },
    }),
    prisma.popSiteOrder.findMany({
      where: { backhaul: { not: null } },
      select: {
        id: true,
        backhaul: true,
        status: true,
      },
    }),
  ]);

  const itemMap = new Map<string, BackhaulTelkomItemSummary>();
  for (const name of options) {
    itemMap.set(name, {
      name,
      isConfigured: true,
      siteCount: 0,
      activeSiteCount: 0,
      orderCount: 0,
      pendingOrderCount: 0,
      sites: [],
    });
  }

  let totalSitesLinked = 0;
  let totalActiveSitesLinked = 0;
  for (const site of sites) {
    const key = site.backhaul?.trim();
    if (!key) continue;
    totalSitesLinked += 1;
    const isActive = site.status_layanan === "Active";
    if (isActive) totalActiveSitesLinked += 1;

    let entry = itemMap.get(key);
    if (!entry) {
      entry = {
        name: key,
        isConfigured: false,
        siteCount: 0,
        activeSiteCount: 0,
        orderCount: 0,
        pendingOrderCount: 0,
        sites: [],
      };
      itemMap.set(key, entry);
    }
    entry.siteCount += 1;
    if (isActive) entry.activeSiteCount += 1;
    entry.sites.push({
      id: site.id,
      site_id: site.site_id,
      kategori_layanan: site.kategori_layanan,
      nama_display: site.nama_perusahaan || site.nama_pic,
      status_layanan: site.status_layanan,
      infrastruktur: site.infrastruktur,
    });
  }

  let totalOrdersLinked = 0;
  for (const order of orders) {
    const key = order.backhaul?.trim();
    if (!key) continue;
    totalOrdersLinked += 1;
    let entry = itemMap.get(key);
    if (!entry) {
      entry = {
        name: key,
        isConfigured: false,
        siteCount: 0,
        activeSiteCount: 0,
        orderCount: 0,
        pendingOrderCount: 0,
        sites: [],
      };
      itemMap.set(key, entry);
    }
    entry.orderCount += 1;
    if (order.status !== "Completed" && order.status !== "Terminated") {
      entry.pendingOrderCount += 1;
    }
  }

  return {
    options,
    items: Array.from(itemMap.values()),
    summary: {
      totalConfigured: options.length,
      totalSitesLinked,
      totalActiveSitesLinked,
      totalOrdersLinked,
    },
  };
}
