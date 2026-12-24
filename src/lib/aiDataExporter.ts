import { prisma } from "@/lib/prisma";
import { getBackhaulTelkomOverview } from "@/lib/backhaulTelkomStore";
import {
  saveAiGeneratedFile,
  type AiDocumentSection,
  type AiFileFormat,
  type AiGeneratedFileMeta,
  type AiPresentationSlide,
  type AiSpreadsheetSheet,
} from "@/lib/aiFileGenerator";

export const ACTIS_EXPORT_DATASETS = [
  "pop_sites",
  "enterprise",
  "orders",
  "icmp_monitors",
  "backhaul_telkom",
  "network_devices",
  "inventory",
  "activity_logs",
  "users",
  "summary",
] as const;

export type ActisExportDataset = (typeof ACTIS_EXPORT_DATASETS)[number];

export function normalizeExportDataset(raw: unknown): ActisExportDataset | null {
  const clean = String(raw || "")
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, "_");
  if ((ACTIS_EXPORT_DATASETS as readonly string[]).includes(clean)) {
    return clean as ActisExportDataset;
  }
  if (clean.includes("pop") || clean === "site" || clean === "sites") return "pop_sites";
  if (clean.includes("enterprise") || clean.includes("dedicated")) return "enterprise";
  if (clean.includes("order") || clean.includes("antrean") || clean.includes("tiket")) {
    return "orders";
  }
  if (clean.includes("icmp") || clean.includes("ping") || clean.includes("monitor")) {
    return "icmp_monitors";
  }
  if (clean.includes("backhaul") || clean.includes("telkom") || clean.includes("metro")) {
    return "backhaul_telkom";
  }
  if (clean.includes("device") || clean.includes("backup") || clean.includes("router")) {
    return "network_devices";
  }
  if (clean.includes("invent") || clean.includes("stok") || clean.includes("barang")) {
    return "inventory";
  }
  if (clean.includes("log") || clean.includes("aktivit")) return "activity_logs";
  if (clean.includes("user") || clean.includes("akun")) return "users";
  if (clean.includes("summary") || clean.includes("ringkas") || clean.includes("all")) {
    return "summary";
  }
  return null;
}

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "-";
  const date = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(date.getTime())) return "-";
  try {
    return date.toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return date.toISOString();
  }
}

function formatContacts(raw: string | null | undefined): string {
  if (!raw) return "-";
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter(Boolean).join(", ") || "-";
  } catch {
    // ignore
  }
  return raw;
}

async function fetchSingleDatasetSheet(
  dataset: Exclude<ActisExportDataset, "summary">,
  options?: { statusFilter?: string; search?: string; limit?: number }
): Promise<AiSpreadsheetSheet> {
  const limit = Math.min(2000, Math.max(10, Number(options?.limit) || 500));
  const statusFilter = options?.statusFilter?.trim() || "";
  const search = options?.search?.trim() || "";

  if (dataset === "pop_sites" || dataset === "enterprise") {
    const isEnterprise = dataset === "enterprise";
    const rows = await prisma.popSite.findMany({
      where: {
        kategori_layanan: isEnterprise ? "Enterprise" : "POP Site",
        ...(statusFilter
          ? { status_layanan: { equals: statusFilter, mode: "insensitive" } }
          : {}),
        ...(search
          ? {
              OR: [
                { site_id: { contains: search, mode: "insensitive" } },
                { nama_pic: { contains: search, mode: "insensitive" } },
                { nama_perusahaan: { contains: search, mode: "insensitive" } },
                { server: { contains: search, mode: "insensitive" } },
                { backhaul: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: { site_id: "asc" },
      take: limit,
    });

    return {
      name: isEnterprise ? "Enterprise" : "POP Site",
      title: isEnterprise
        ? "Data Layanan Enterprise Dedicated ACTIS"
        : "Data POP Site ACTIS",
      columns: [
        "Site ID",
        "Nama PIC",
        "Perusahaan",
        "Kontak",
        "Status",
        "Bandwidth",
        "Infrastruktur",
        "Media Koneksi",
        "Server/BRAS",
        "Backhaul",
        "VLAN",
        "IP Public",
        "IP Private",
        "SID",
        "Go Live",
      ],
      rows: rows.map((r) => [
        r.site_id,
        r.nama_pic,
        r.nama_perusahaan || "-",
        formatContacts(r.kontak_pic),
        r.status_layanan,
        r.kapasitas_layanan || r.layanan_dedicated || "-",
        r.infrastruktur || "-",
        r.media_koneksi || "-",
        r.server || "-",
        r.backhaul || "-",
        r.vlan ?? "-",
        r.ip_public || "-",
        r.ip_private || "-",
        r.sid || "-",
        fmtDate(r.waktu_go_live),
      ]),
    };
  }

  if (dataset === "orders") {
    const rows = await prisma.popSiteOrder.findMany({
      where: {
        ...(statusFilter
          ? { status: { equals: statusFilter, mode: "insensitive" } }
          : {}),
        ...(search
          ? {
              OR: [
                { ticket_number: { contains: search, mode: "insensitive" } },
                { nama_pic: { contains: search, mode: "insensitive" } },
                { nama_perusahaan: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: { created_at: "desc" },
      take: limit,
    });

    return {
      name: "Antrean Orders",
      title: "Data Antrean & Tiket Layanan ACTIS",
      columns: [
        "No. Tiket",
        "Kategori",
        "Tipe Order",
        "Status",
        "Nama PIC",
        "Perusahaan",
        "Kontak",
        "Bandwidth",
        "VLAN",
        "Server",
        "Backhaul",
        "Tanggal Masuk",
      ],
      rows: rows.map((r) => [
        r.ticket_number,
        r.kategori_layanan,
        r.tipe_order,
        r.status,
        r.nama_pic,
        r.nama_perusahaan || "-",
        formatContacts(r.kontak_pic),
        r.kapasitas_layanan || r.layanan_dedicated || "-",
        r.vlan ?? "-",
        r.server || "-",
        r.backhaul || "-",
        fmtDate(r.created_at),
      ]),
    };
  }

  if (dataset === "icmp_monitors") {
    const rows = await prisma.icmpMonitor.findMany({
      where: {
        ...(statusFilter
          ? { status: { equals: statusFilter, mode: "insensitive" } }
          : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { ip_address: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ status: "asc" }, { name: "asc" }],
      take: limit,
    });

    return {
      name: "ICMP Monitor",
      title: "Laporan Status ICMP Ping Monitor ACTIS",
      columns: [
        "Nama Target",
        "IP Address",
        "Kategori",
        "Status",
        "Latency (ms)",
        "Uptime (%)",
        "Interval (s)",
        "Cek Terakhir",
      ],
      rows: rows.map((r) => [
        r.name,
        r.ip_address,
        r.kategori,
        r.status,
        r.latency_ms !== null ? Number(r.latency_ms.toFixed(2)) : "-",
        Number(r.uptime_pct.toFixed(2)),
        r.interval_sec,
        fmtDate(r.last_checked_at),
      ]),
    };
  }

  if (dataset === "backhaul_telkom") {
    const overview = await getBackhaulTelkomOverview();
    return {
      name: "Backhaul Telkom",
      title: "Kapasitas & Utilisasi Backhaul Telkom ACTIS",
      columns: [
        "Nama Backhaul",
        "Kapasitas (Mbps)",
        "Terpakai (Mbps)",
        "Sisa (Mbps)",
        "Utilisasi (%)",
        "Ambang Warning (%)",
        "Status",
        "Site Aktif",
        "POP Site (Mbps)",
        "LocalLoop (Mbps)",
        "Enterprise (Mbps)",
      ],
      rows: overview.items.map((item) => [
        item.name,
        item.capacityMbps,
        item.bandwidth.totalUsedMbps,
        item.remainingMbps ?? "-",
        item.utilizationPct ?? "-",
        item.warningThresholdPct,
        item.alertStatus.toUpperCase(),
        item.activeSiteCount,
        item.bandwidth.popSiteMbps,
        item.bandwidth.localLoopMbps,
        item.bandwidth.enterpriseDedicatedMbps,
      ]),
    };
  }

  if (dataset === "network_devices") {
    // STRICTLY exclude password_enc, enable_password_enc, ssh_private_key_enc
    const rows = await prisma.networkDevice.findMany({
      where: search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { host: { contains: search, mode: "insensitive" } },
              { vendor: { contains: search, mode: "insensitive" } },
              { device_group: { contains: search, mode: "insensitive" } },
            ],
          }
        : undefined,
      select: {
        name: true,
        host: true,
        port: true,
        vendor: true,
        platform: true,
        device_group: true,
        protocol: true,
        username: true,
        auto_backup_enabled: true,
        last_status: true,
        last_backup_at: true,
        _count: { select: { backups: true } },
      },
      orderBy: { name: "asc" },
      take: limit,
    });

    return {
      name: "Perangkat Network",
      title: "Daftar Perangkat Network & Status Backup Config ACTIS",
      columns: [
        "Nama Perangkat",
        "Host / IP",
        "Port",
        "Vendor",
        "Platform",
        "Grup",
        "Protokol",
        "Username SSH",
        "Auto Backup",
        "Status Terakhir",
        "Total Backup",
        "Backup Terakhir",
      ],
      rows: rows.map((r) => [
        r.name,
        r.host,
        r.port,
        r.vendor.toUpperCase(),
        r.platform || "-",
        r.device_group || "-",
        r.protocol.toUpperCase(),
        r.username || "-",
        r.auto_backup_enabled ? "Aktif" : "Nonaktif",
        r.last_status,
        r._count.backups,
        fmtDate(r.last_backup_at),
      ]),
    };
  }

  if (dataset === "inventory") {
    const rows = await prisma.inventoryItem.findMany({
      where: {
        is_active: true,
        ...(search
          ? {
              OR: [
                { code: { contains: search, mode: "insensitive" } },
                { name: { contains: search, mode: "insensitive" } },
                { brand: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: {
        category: { select: { name: true } },
        stock: true,
      },
      orderBy: { code: "asc" },
      take: limit,
    });

    return {
      name: "Inventory",
      title: "Data Master Barang & Stok Inventory ACTIS",
      columns: [
        "Kode Barang",
        "Nama Barang",
        "Kategori",
        "Tipe",
        "Brand/Model",
        "Satuan",
        "Stok Tersedia",
        "Sedang Dipakai",
        "Stok Minimum",
        "Total Masuk",
        "Total Keluar",
        "Lokasi Simpan",
      ],
      rows: rows.map((r) => [
        r.code,
        r.name,
        r.category?.name || "-",
        r.type,
        [r.brand, r.model].filter(Boolean).join(" ") || "-",
        r.unit,
        r.stock ? Number(r.stock.available_stock) : 0,
        r.stock ? Number(r.stock.total_in_use) : 0,
        Number(r.min_stock),
        r.stock ? Number(r.stock.total_in) : 0,
        r.stock ? Number(r.stock.total_out) : 0,
        r.storage_location || "-",
      ]),
    };
  }

  if (dataset === "activity_logs") {
    const rows = await prisma.appActivityLog.findMany({
      where: search
        ? {
            OR: [
              { nama_lengkap: { contains: search, mode: "insensitive" } },
              { aktifitas: { contains: search, mode: "insensitive" } },
              { tipe: { contains: search, mode: "insensitive" } },
            ],
          }
        : undefined,
      orderBy: { created_at: "desc" },
      take: Math.min(500, limit),
    });

    return {
      name: "Log Aktivitas",
      title: "Audit Log Aktivitas Aplikasi ACTIS",
      columns: ["Waktu", "Nama", "Email", "IP Address", "Tipe", "Aktivitas", "Detail"],
      rows: rows.map((r) => [
        fmtDate(r.created_at),
        r.nama_lengkap,
        r.email || "-",
        r.ip_address,
        r.tipe,
        r.aktifitas,
        r.detail || "-",
      ]),
    };
  }

  // users — STRICTLY exclude password_hash
  const rows = await prisma.user.findMany({
    select: {
      nama: true,
      email: true,
      username: true,
      role: true,
      created_at: true,
    },
    orderBy: { nama: "asc" },
    take: limit,
  });

  return {
    name: "Users ACTIS",
    title: "Daftar Akun Pengguna ACTIS (Tanpa Kredensial)",
    columns: ["Nama", "Email", "Username", "Role", "Tanggal Dibuat"],
    rows: rows.map((r) => [
      r.nama,
      r.email,
      r.username || "-",
      r.role,
      fmtDate(r.created_at),
    ]),
  };
}

export async function exportActisDatasetToFile(params: {
  dataset: ActisExportDataset;
  format: AiFileFormat;
  userId: string;
  authorName: string;
  sessionId?: string | null;
  customTitle?: string;
  filename?: string;
  statusFilter?: string;
  search?: string;
  limit?: number;
}): Promise<{ file: AiGeneratedFileMeta; rowCount: number; sheetCount: number }> {
  if (params.dataset === "summary") {
    const [popSheet, entSheet, orderSheet, icmpSheet, bhSheet, devSheet, invSheet] =
      await Promise.all([
        fetchSingleDatasetSheet("pop_sites", { limit: 200 }),
        fetchSingleDatasetSheet("enterprise", { limit: 200 }),
        fetchSingleDatasetSheet("orders", { limit: 200 }),
        fetchSingleDatasetSheet("icmp_monitors", { limit: 200 }),
        fetchSingleDatasetSheet("backhaul_telkom", { limit: 200 }),
        fetchSingleDatasetSheet("network_devices", { limit: 200 }),
        fetchSingleDatasetSheet("inventory", { limit: 200 }),
      ]);

    const allSheets = [
      {
        name: "Ringkasan KPI",
        title: "Ringkasan Eksekutif Operasional ACTIS",
        columns: ["Modul / Data", "Jumlah Record"],
        rows: [
          ["POP Site", popSheet.rows.length],
          ["Enterprise Dedicated", entSheet.rows.length],
          ["Antrean & Tiket Orders", orderSheet.rows.length],
          ["Target ICMP Monitor", icmpSheet.rows.length],
          ["Link Backhaul Telkom", bhSheet.rows.length],
          ["Perangkat Network (Backup)", devSheet.rows.length],
          ["Barang Inventory Aktif", invSheet.rows.length],
        ],
      },
      popSheet,
      entSheet,
      orderSheet,
      icmpSheet,
      bhSheet,
      devSheet,
      invSheet,
    ];

    const totalRows =
      popSheet.rows.length +
      entSheet.rows.length +
      orderSheet.rows.length +
      icmpSheet.rows.length +
      bhSheet.rows.length +
      devSheet.rows.length +
      invSheet.rows.length;

    const title = params.customTitle || "Laporan Ringkasan Operasional ACTIS";
    const sections: AiDocumentSection[] = allSheets.map((sh) => ({
      heading: sh.title || sh.name,
      table: {
        headers: sh.columns,
        rows: sh.rows.slice(0, 60),
      },
    }));
    const slides: AiPresentationSlide[] = allSheets.map((sh) => ({
      title: sh.title || sh.name,
      subtitle: `Total data tercatat: ${sh.rows.length} record`,
      table: {
        headers: sh.columns.slice(0, 7),
        rows: sh.rows.slice(0, 10).map((r) => r.slice(0, 7)),
      },
    }));

    const file = await saveAiGeneratedFile({
      userId: params.userId,
      sessionId: params.sessionId,
      spec: {
        format: params.format,
        filename: params.filename || `laporan-ringkasan-actis-${new Date().toISOString().slice(0, 10)}`,
        title,
        subtitle: "Ekspor langsung data operasional live PostgreSQL ACTIS",
        author: params.authorName,
        description: `Ringkasan gabungan (${totalRows} baris dari ${allSheets.length - 1} modul)`,
        sheets: allSheets,
        sections,
        slides,
        jsonData: Object.fromEntries(
          allSheets.map((sh) => [
            sh.name,
            sh.rows.map((r) =>
              Object.fromEntries(sh.columns.map((c, idx) => [c, r[idx]]))
            ),
          ])
        ),
      },
    });

    return { file, rowCount: totalRows, sheetCount: allSheets.length };
  }

  const sheet = await fetchSingleDatasetSheet(params.dataset, {
    statusFilter: params.statusFilter,
    search: params.search,
    limit: params.limit,
  });

  const title = params.customTitle || sheet.title || `Export ${params.dataset}`;
  const file = await saveAiGeneratedFile({
    userId: params.userId,
    sessionId: params.sessionId,
    spec: {
      format: params.format,
      filename:
        params.filename ||
        `export-${params.dataset}-${new Date().toISOString().slice(0, 10)}`,
      title,
      subtitle: `Ekspor data live ACTIS (${sheet.rows.length} record)`,
      author: params.authorName,
      description: `${title} • ${sheet.rows.length} baris`,
      sheets: [sheet],
      sections: [
        {
          heading: sheet.name,
          paragraphs: [
            `Dataset: ${params.dataset} | Total baris: ${sheet.rows.length}${
              params.statusFilter ? ` | Filter status: ${params.statusFilter}` : ""
            }${params.search ? ` | Pencarian: "${params.search}"` : ""}`,
          ],
          table: {
            headers: sheet.columns,
            rows: sheet.rows,
          },
        },
      ],
      slides: [
        {
          title,
          subtitle: `Total data: ${sheet.rows.length} record`,
          table: {
            headers: sheet.columns.slice(0, 7),
            rows: sheet.rows.slice(0, 10).map((r) => r.slice(0, 7)),
          },
        },
      ],
      jsonData: {
        dataset: params.dataset,
        total: sheet.rows.length,
        generatedAt: new Date().toISOString(),
        rows: sheet.rows.map((r) =>
          Object.fromEntries(sheet.columns.map((col, idx) => [col, r[idx]]))
        ),
      },
    },
  });

  return { file, rowCount: sheet.rows.length, sheetCount: 1 };
}
