import { prisma } from "@/lib/prisma";
import { serializeDeviceSafe } from "@/lib/backupSerializer";
import {
  getBackupGlobalSettings,
  runBackupForDevice,
} from "@/lib/backupSchedulerService";
import {
  executeDeviceCommandsViaSsh,
  testDeviceSshConnection,
} from "@/lib/networkSshService";
import {
  classifyNetworkCommands,
  type CommandRiskLevel,
} from "@/lib/aiCommandClassifier";
import { pingHost } from "@/lib/icmpMonitorService";
import { recordActivity } from "@/lib/activityLogService";
import { isRestrictedNetworkTarget } from "@/lib/networkSafety";
import type { AiExecutionPolicy } from "@/lib/aiSettingsStore";
import type {
  AiDocumentSection,
  AiGeneratedFileMeta,
  AiPresentationSlide,
  AiSpreadsheetSheet,
} from "@/lib/aiFileGenerator";

const AI_EXPORT_DATASET_ENUM = [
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

function shortFormatLabel(raw: unknown): string {
  const clean = String(raw || "docx")
    .toLowerCase()
    .trim()
    .replace(/^\./, "");
  if (clean === "word" || clean === "doc") return "docx";
  if (clean === "powerpoint" || clean === "ppt") return "pptx";
  if (clean === "excel" || clean === "xls") return "xlsx";
  if (clean === "markdown") return "md";
  if (clean === "text") return "txt";
  return clean || "docx";
}

export interface AiToolDeclaration {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface AiToolTrace {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  status: "success" | "error" | "approval_required" | "blocked";
  summary: string;
  outputPreview?: string;
  durationMs?: number;
}

export interface AiPendingDevicePayload {
  id?: string;
  name: string;
  host: string;
  port: number;
  vendor: string;
  platform?: string | null;
  device_group?: string | null;
  protocol?: "ssh" | "manual";
  username?: string | null;
  custom_command?: string | null;
  pre_command?: string | null;
}

export interface AiPendingCommandAction {
  id: string;
  actionType?: "cli_exec" | "device_create" | "device_update";
  deviceId: string;
  deviceName: string;
  host: string;
  port: number;
  vendor: string;
  commands: string[];
  riskLevel: CommandRiskLevel;
  reasons: string[];
  purpose?: string;
  devicePayload?: AiPendingDevicePayload;
}

export interface AiToolExecutionContext {
  sessionId?: string | null;
  sessionCookie?: string | null;
  adminUser: {
    id: string;
    nama: string;
    email: string;
    role: string;
  };
  clientIp: string;
  userAgent: string;
  executionPolicy: AiExecutionPolicy;
  traces: AiToolTrace[];
  pendingApprovals: AiPendingCommandAction[];
  generatedFiles: AiGeneratedFileMeta[];
  onProgress?: (event: {
    type: "status" | "trace";
    message?: string;
    trace?: AiToolTrace;
  }) => void;
}

export const ACTIS_AI_TOOL_DECLARATIONS: AiToolDeclaration[] = [
  {
    name: "list_network_devices",
    description:
      "Mengambil daftar perangkat jaringan (MikroTik, Huawei VRP/OLT, Cisco, Juniper, Custom) yang terdaftar pada menu Backup Config ACTIS beserta status SSH, host, vendor, dan waktu backup terakhir.",
    parameters: {
      type: "object",
      properties: {
        search: {
          type: "string",
          description: "Filter opsional nama perangkat, host/IP, atau group.",
        },
        vendor: {
          type: "string",
          description: "Filter opsional vendor (mikrotik, huawei, cisco, juniper, custom).",
        },
      },
    },
  },
  {
    name: "get_device_latest_backup",
    description:
      "Membaca konfigurasi backup terbaru milik sebuah perangkat jaringan dari database ACTIS. Gunakan filter keyword jika ingin mencari baris spesifik (misal bgp, vlan, ospf, interface, ip address).",
    parameters: {
      type: "object",
      properties: {
        device_id: {
          type: "string",
          description: "ID UUID perangkat (dari list_network_devices).",
        },
        device_name: {
          type: "string",
          description: "Alternatif pencarian nama perangkat jika device_id belum diketahui.",
        },
        keyword: {
          type: "string",
          description: "Kata kunci opsional untuk menyaring baris konfigurasi tertentu.",
        },
      },
    },
  },
  {
    name: "test_device_ssh",
    description:
      "Mengetes konektivitas SSH langsung ke perangkat jaringan yang terdaftar di ACTIS dan mengukur latensi koneksi.",
    parameters: {
      type: "object",
      properties: {
        device_id: {
          type: "string",
          description: "ID perangkat dari list_network_devices.",
        },
        device_name: {
          type: "string",
          description: "Nama atau host perangkat jika ID tidak disebut.",
        },
      },
    },
  },
  {
    name: "execute_network_command",
    description:
      "Menjalankan perintah CLI melalui SSH ke perangkat jaringan yang terdaftar di ACTIS. Perintah read-only/diagnostik (print/display/show/ping) dijalankan langsung, sedangkan perintah ubah konfigurasi atau kritis akan memeriksa kebijakan persetujuan Administrator.",
    parameters: {
      type: "object",
      properties: {
        device_id: {
          type: "string",
          description: "ID perangkat target (prioritaskan jika tersedia dari list_network_devices).",
        },
        device_name: {
          type: "string",
          description: "Nama atau IP host perangkat target yang terdaftar.",
        },
        commands: {
          type: "array",
          items: { type: "string" },
          description:
            "Daftar baris perintah CLI yang akan dijalankan berurutan sesuai vendor perangkat.",
        },
        reason: {
          type: "string",
          description: "Penjelasan singkat tujuan teknis perintah dijalankan.",
        },
      },
      required: ["commands"],
    },
  },
  {
    name: "ping_network_target",
    description:
      "Melakukan live ICMP Ping test ke IP/hostname atau berdasarkan nama POP Site di ACTIS untuk cek status UP/DOWN dan latency ms.",
    parameters: {
      type: "object",
      properties: {
        target: {
          type: "string",
          description: "Alamat IPv4/IPv6 publik, hostname, atau nama POP Site.",
        },
      },
      required: ["target"],
    },
  },
  {
    name: "get_actis_operational_summary",
    description:
      "Mengambil ringkasan data operasional real-time ACTIS: jumlah POP Site, antrean order aktif, monitor ICMP UP/DOWN, perangkat backup, stok inventory, dan log aktivitas terbaru.",
    parameters: {
      type: "object",
      properties: {
        focus: {
          type: "string",
          description:
            "Opsional area fokus: all, monitoring, orders, sites, inventory, backups.",
        },
      },
    },
  },
  {
    name: "get_device_backup_history",
    description:
      "Melihat daftar riwayat snapshot backup terbaru dari perangkat jaringan terdaftar (hingga 10 backup terakhir beserta tanggal, status, baris, dan diff penambahan/pengurangan).",
    parameters: {
      type: "object",
      properties: {
        device_id: {
          type: "string",
          description: "ID UUID perangkat (opsional jika device_name diberikan).",
        },
        device_name: {
          type: "string",
          description: "Nama atau host perangkat.",
        },
      },
    },
  },
  {
    name: "pull_device_backup",
    description:
      "Menarik dan menulis snapshot backup konfigurasi baru secara live via SSH dari perangkat terdaftar lalu menyimpannya ke database Backup Config ACTIS.",
    parameters: {
      type: "object",
      properties: {
        device_id: {
          type: "string",
          description: "ID UUID perangkat target.",
        },
        device_name: {
          type: "string",
          description: "Nama atau host perangkat target.",
        },
      },
    },
  },
  {
    name: "create_network_device",
    description:
      "Menyiapkan penambahan perangkat jaringan baru ke database Backup Config ACTIS. Mengembalikan kartu persetujuan Administrator agar Admin dapat meninjau field dan mengisi password SSH dengan aman sebelum disimpan.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nama perangkat (misal: Router-POP-Sukabumi)." },
        host: { type: "string", description: "IP Address atau hostname perangkat." },
        port: { type: "number", description: "Port SSH (default 22)." },
        vendor: {
          type: "string",
          description: "Vendor: mikrotik, huawei, cisco, juniper, atau custom.",
        },
        platform: { type: "string", description: "Opsional label platform/seri." },
        device_group: { type: "string", description: "Opsional grup perangkat (Core, POP, OLT, dll.)." },
        protocol: { type: "string", description: "ssh atau manual (default ssh)." },
        username: { type: "string", description: "Username SSH perangkat (opsional)." },
        custom_command: { type: "string", description: "Opsional perintah backup custom." },
        reason: { type: "string", description: "Alasan penambahan perangkat." },
      },
      required: ["name", "host", "vendor"],
    },
  },
  {
    name: "update_network_device",
    description:
      "Menyiapkan pembaruan data perangkat jaringan yang sudah terdaftar di Backup Config ACTIS (nama, host, port, vendor, grup, username, atau perintah backup custom) melalui kartu konfirmasi Administrator.",
    parameters: {
      type: "object",
      properties: {
        device_id: { type: "string", description: "ID UUID perangkat yang akan diubah." },
        device_name: { type: "string", description: "Nama perangkat saat ini (jika ID tidak diketahui)." },
        name: { type: "string", description: "Nama baru (opsional)." },
        host: { type: "string", description: "IP/Host baru (opsional)." },
        port: { type: "number", description: "Port SSH baru (opsional)." },
        vendor: { type: "string", description: "Vendor baru (opsional)." },
        device_group: { type: "string", description: "Grup baru (opsional)." },
        username: { type: "string", description: "Username SSH baru (opsional)." },
        custom_command: { type: "string", description: "Perintah backup custom baru (opsional)." },
        reason: { type: "string", description: "Penjelasan perubahan." },
      },
    },
  },
  {
    name: "create_document_file",
    description:
      "Membuat file biner/teks asli siap unduh langsung di obrolan AI (Word .docx, PowerPoint .pptx, Excel .xlsx, PDF .pdf, CSV .csv, Markdown .md, Text .txt, atau JSON .json). Gunakan tool ini untuk membuat dokumentasi, panduan, laporan custom, proposal, slide presentasi, tabel, atau rekap data hasil analisis.",
    parameters: {
      type: "object",
      properties: {
        format: {
          type: "string",
          enum: ["docx", "pptx", "xlsx", "pdf", "csv", "md", "txt", "json"],
          description: "Format output file yang diminta.",
        },
        filename: {
          type: "string",
          description: "Nama file tanpa/dengan ekstensi (misal: panduan-actis-lengkap).",
        },
        title: {
          type: "string",
          description: "Judul utama dokumen / presentasi / laporan.",
        },
        subtitle: {
          type: "string",
          description: "Subjudul atau ringkasan singkat (opsional).",
        },
        sections: {
          type: "array",
          description: "Daftar bagian dokumen (cocok untuk docx, pdf, md, txt).",
          items: {
            type: "object",
            properties: {
              heading: { type: "string" },
              paragraphs: { type: "array", items: { type: "string" } },
              bullets: { type: "array", items: { type: "string" } },
              code: { type: "string" },
              table: {
                type: "object",
                properties: {
                  headers: { type: "array", items: { type: "string" } },
                  rows: {
                    type: "array",
                    items: { type: "array", items: { type: "string" } },
                  },
                },
              },
              images: {
                type: "array",
                description:
                  "Opsional daftar screenshot PNG asli (ambil terlebih dahulu dengan capture_webapp_screenshot) untuk disematkan langsung ke Word/PDF.",
                items: {
                  type: "object",
                  properties: {
                    file_id: {
                      type: "string",
                      description: "ID file screenshot PNG dari hasil tool capture_webapp_screenshot.",
                    },
                    caption: { type: "string", description: "Keterangan gambar di bawah screenshot." },
                  },
                  required: ["file_id"],
                },
              },
            },
          },
        },
        slides: {
          type: "array",
          description: "Daftar slide presentasi (khusus pptx; opsional jika sections diisi).",
          items: {
            type: "object",
            properties: {
              title: { type: "string" },
              subtitle: { type: "string" },
              bullets: { type: "array", items: { type: "string" } },
              notes: { type: "string" },
              table: {
                type: "object",
                properties: {
                  headers: { type: "array", items: { type: "string" } },
                  rows: {
                    type: "array",
                    items: { type: "array", items: { type: "string" } },
                  },
                },
              },
              images: {
                type: "array",
                description: "Opsional screenshot PNG asli dari capture_webapp_screenshot untuk disematkan ke slide PowerPoint.",
                items: {
                  type: "object",
                  properties: {
                    file_id: { type: "string" },
                    caption: { type: "string" },
                  },
                  required: ["file_id"],
                },
              },
            },
          },
        },
        sheets: {
          type: "array",
          description: "Daftar sheet workbook (khusus xlsx/csv; opsional jika sections berisi tabel).",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              title: { type: "string" },
              columns: { type: "array", items: { type: "string" } },
              rows: {
                type: "array",
                items: { type: "array", items: { type: "string" } },
              },
            },
          },
        },
        raw_content: {
          type: "string",
          description: "Isi teks/markdown mentah opsional jika tidak memakai sections/slides/sheets.",
        },
      },
      required: ["format", "title"],
    },
  },
  {
    name: "export_actis_data",
    description:
      "Menarik dan mengekspor data LIVE langsung dari database PostgreSQL ACTIS menjadi file siap unduh (.xlsx, .csv, .pdf, .docx, .pptx, atau .json). Kredensial sensitif (password/private key) otomatis dikecualikan.",
    parameters: {
      type: "object",
      properties: {
        dataset: {
          type: "string",
          enum: [...AI_EXPORT_DATASET_ENUM],
          description:
            "Jenis data ACTIS: pop_sites, enterprise, orders, icmp_monitors, backhaul_telkom, network_devices, inventory, activity_logs, users, atau summary (gabungan semua modul).",
        },
        format: {
          type: "string",
          enum: ["xlsx", "csv", "pdf", "docx", "pptx", "json"],
          description: "Format file hasil export (default xlsx).",
        },
        filename: { type: "string", description: "Nama file opsional." },
        title: { type: "string", description: "Judul laporan opsional." },
        status_filter: {
          type: "string",
          description: "Filter status opsional (misal: Active, DOWN, UP, In Progress).",
        },
        search: {
          type: "string",
          description: "Filter kata kunci pencarian opsional.",
        },
        limit: {
          type: "number",
          description: "Batas maksimum baris (default 500, maks 2000).",
        },
      },
      required: ["dataset", "format"],
    },
  },
  {
    name: "capture_webapp_screenshot",
    description:
      "Mengambil screenshot PNG asli (live render headless browser 1440x900) dari halaman internal web-app ACTIS yang sedang login (misal /dashboard, /queue, /pop-sites, /enterprise, /ipam, /vlan, /monitoring, /backhaul-telkom, /dcim/racks, /dcim/otbs, /inventory/dashboard, /inventory/items, /tools/mikrotik, /tools/documents, /tools/documents/history, /backups, /tacacs, /settings/users, /settings/access-levels, /ai-assistant, /login). Screenshot otomatis tampil langsung di obrolan live chat dan mengembalikan `file_id` yang bisa langsung disematkan ke file Word (.docx), PowerPoint (.pptx), PDF (.pdf), atau Markdown (.md) via tool `create_document_file`.",
    parameters: {
      type: "object",
      properties: {
        route: {
          type: "string",
          description: "Path relatif halaman internal ACTIS (diawali '/'), contoh: /dashboard atau /pop-sites.",
        },
        caption: {
          type: "string",
          description: "Judul / keterangan gambar untuk ditampilkan di chat & dokumen.",
        },
        filename: {
          type: "string",
          description: "Nama file PNG opsional (tanpa ekstensi).",
        },
        full_page: {
          type: "boolean",
          description: "true untuk menangkap seluruh halaman ke bawah; false (default) untuk area layar 1440x900 yang tajam.",
        },
        wait_ms: {
          type: "number",
          description: "Waktu tunggu render data klien ms (default 2200, maks 4500).",
        },
      },
      required: ["route"],
    },
  },
];

async function resolveRegisteredDevice(args: Record<string, unknown>) {
  const deviceId = typeof args.device_id === "string" ? args.device_id.trim() : "";
  const deviceName = typeof args.device_name === "string" ? args.device_name.trim() : "";

  if (deviceId) {
    const byId = await prisma.networkDevice.findUnique({ where: { id: deviceId } });
    if (byId) return byId;
  }

  if (deviceName) {
    const all = await prisma.networkDevice.findMany({
      orderBy: { name: "asc" },
    });
    const q = deviceName.toLowerCase();
    const exact =
      all.find((d) => d.name.toLowerCase() === q || d.host.toLowerCase() === q) ||
      all.find(
        (d) =>
          d.name.toLowerCase().includes(q) || d.host.toLowerCase().includes(q)
      );
    if (exact) return exact;
  }

  return null;
}

function truncateText(text: string, maxChars = 7500): string {
  if (!text || text.length <= maxChars) return text;
  const half = Math.floor(maxChars / 2) - 80;
  return `${text.slice(0, half)}\n\n... [Output dipotong: ${text.length} total karakter] ...\n\n${text.slice(-half)}`;
}

export async function executeActisAiTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  ctx: AiToolExecutionContext
): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const startedAt = Date.now();
  const traceId = `${toolName}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const pushTrace = (trace: AiToolTrace) => {
    ctx.traces.push(trace);
    ctx.onProgress?.({ type: "trace", trace });
  };

  ctx.onProgress?.({
    type: "status",
    message:
      toolName === "list_network_devices"
        ? "Memeriksa daftar perangkat network..."
        : toolName === "test_device_ssh"
        ? `Menguji koneksi SSH${rawArgs.device_name ? ` ke ${rawArgs.device_name}` : ""}...`
        : toolName === "execute_network_command"
        ? `Menyiapkan/menjalankan perintah CLI${rawArgs.device_name ? ` di ${rawArgs.device_name}` : ""}...`
        : toolName === "get_device_latest_backup" || toolName === "get_device_backup_history"
        ? `Membaca backup config${rawArgs.device_name ? ` ${rawArgs.device_name}` : ""}...`
        : toolName === "pull_device_backup"
        ? `Menarik & menyimpan backup live${rawArgs.device_name ? ` dari ${rawArgs.device_name}` : ""}...`
        : toolName === "ping_network_target"
        ? `Melakukan ICMP Ping ke ${rawArgs.target || "target"}...`
        : toolName === "create_network_device" || toolName === "update_network_device"
        ? "Menyiapkan formulir konfirmasi perubahan perangkat..."
        : toolName === "create_document_file"
        ? `Membuat file .${shortFormatLabel(rawArgs.format)} (${rawArgs.title || "dokumen"})...`
        : toolName === "export_actis_data"
        ? `Mengekspor data live '${rawArgs.dataset || "summary"}' ke .${shortFormatLabel(rawArgs.format || "xlsx")}...`
        : toolName === "capture_webapp_screenshot"
        ? `Mengambil screenshot live halaman ${rawArgs.route || "/dashboard"}...`
        : "Mengambil ringkasan operasional ACTIS...",
  });

  try {
    if (toolName === "list_network_devices") {
      const search = String(rawArgs.search || "").toLowerCase().trim();
      const vendor = String(rawArgs.vendor || "").toLowerCase().trim();
      const [devices, globalSettings] = await Promise.all([
        prisma.networkDevice.findMany({
          include: {
            pop_site: { select: { id: true, site_id: true, nama_pic: true } },
            _count: { select: { backups: true } },
          },
          orderBy: { name: "asc" },
        }),
        getBackupGlobalSettings().catch(() => null),
      ]);

      const filtered = devices
        .filter((d) => {
          if (vendor && d.vendor.toLowerCase() !== vendor) return false;
          if (search) {
            const hay = `${d.name} ${d.host} ${d.vendor} ${d.platform || ""} ${d.device_group || ""}`.toLowerCase();
            if (!hay.includes(search)) return false;
          }
          return true;
        })
        .map((d) => serializeDeviceSafe(d, globalSettings));

      pushTrace({
        id: traceId,
        toolName,
        args: rawArgs,
        status: "success",
        summary: `Ditemukan ${filtered.length} perangkat jaringan`,
        durationMs: Date.now() - startedAt,
      });

      return {
        ok: true,
        data: {
          total: filtered.length,
          devices: filtered.slice(0, 40),
        },
      };
    }

    if (toolName === "get_device_latest_backup") {
      const device = await resolveRegisteredDevice(rawArgs);
      if (!device) {
        pushTrace({
          id: traceId,
          toolName,
          args: rawArgs,
          status: "error",
          summary: "Perangkat tidak ditemukan di database ACTIS",
          durationMs: Date.now() - startedAt,
        });
        return {
          ok: false,
          data: {
            error:
              "Perangkat tidak ditemukan. Gunakan list_network_devices terlebih dahulu untuk melihat daftar perangkat terdaftar.",
          },
        };
      }

      const latest = await prisma.networkConfigBackup.findFirst({
        where: { device_id: device.id, status: "SUCCESS" },
        orderBy: { created_at: "desc" },
      });

      if (!latest) {
        pushTrace({
          id: traceId,
          toolName,
          args: rawArgs,
          status: "success",
          summary: `Belum ada backup sukses untuk ${device.name}`,
          durationMs: Date.now() - startedAt,
        });
        return {
          ok: true,
          data: {
            device: { id: device.id, name: device.name, host: device.host, vendor: device.vendor },
            hasBackup: false,
            message: "Belum ada snapshot backup config yang sukses untuk perangkat ini.",
          },
        };
      }

      const keyword = String(rawArgs.keyword || "").trim().toLowerCase();
      let snippet = latest.config_content || "";
      if (keyword) {
        const lines = snippet.split(/\r?\n/);
        const matched = lines.filter((line) => line.toLowerCase().includes(keyword));
        snippet =
          matched.length > 0
            ? matched.slice(0, 120).join("\n")
            : `(Tidak ditemukan baris yang mengandung '${keyword}' dalam ${lines.length} baris konfigurasi.)`;
      } else {
        snippet = truncateText(snippet, 6500);
      }

      pushTrace({
        id: traceId,
        toolName,
        args: rawArgs,
        status: "success",
        summary: `Membaca backup ${device.name} (${latest.line_count} baris)`,
        durationMs: Date.now() - startedAt,
      });

      return {
        ok: true,
        data: {
          device: { id: device.id, name: device.name, host: device.host, vendor: device.vendor },
          hasBackup: true,
          backupId: latest.id,
          createdAt: latest.created_at.toISOString(),
          commandUsed: latest.command_used,
          lineCount: latest.line_count,
          keywordFilter: keyword || null,
          configSnippet: snippet,
        },
      };
    }

    if (toolName === "test_device_ssh") {
      const device = await resolveRegisteredDevice(rawArgs);
      if (!device) {
        pushTrace({
          id: traceId,
          toolName,
          args: rawArgs,
          status: "error",
          summary: "Perangkat tidak ditemukan",
          durationMs: Date.now() - startedAt,
        });
        return { ok: false, data: { error: "Perangkat tidak ditemukan di Backup Config." } };
      }
      if (device.protocol !== "ssh") {
        pushTrace({
          id: traceId,
          toolName,
          args: rawArgs,
          status: "error",
          summary: `${device.name} bukan mode SSH (protocol=${device.protocol})`,
          durationMs: Date.now() - startedAt,
        });
        return {
          ok: false,
          data: { error: `Perangkat '${device.name}' menggunakan mode manual, bukan SSH.` },
        };
      }
      if (isRestrictedNetworkTarget(device.host)) {
        pushTrace({
          id: traceId,
          toolName,
          args: rawArgs,
          status: "blocked",
          summary: `Target host ${device.host} diblokir SSRF guard`,
          durationMs: Date.now() - startedAt,
        });
        return {
          ok: false,
          data: { error: `Target host '${device.host}' ditolak oleh keamanan SSRF.` },
        };
      }

      const res = await testDeviceSshConnection(device, { connectTimeoutMs: 10000 });
      recordActivity({
        nama_lengkap: ctx.adminUser.nama,
        email: ctx.adminUser.email,
        ip_address: ctx.clientIp,
        tipe: "AI_NETWORK_EXEC",
        aktifitas: `AI Test SSH ke ${device.name} (${device.host}:${device.port})`,
        detail: `${res.message}`,
        user_agent: ctx.userAgent,
      }).catch(() => {});

      pushTrace({
        id: traceId,
        toolName,
        args: rawArgs,
        status: "success",
        summary: `SSH OK ke ${device.name} (${res.durationMs} ms)`,
        outputPreview: res.preview,
        durationMs: res.durationMs,
      });

      return {
        ok: true,
        data: {
          device: { id: device.id, name: device.name, host: device.host, vendor: device.vendor },
          ...res,
        },
      };
    }

    if (toolName === "execute_network_command") {
      const device = await resolveRegisteredDevice(rawArgs);
      if (!device) {
        pushTrace({
          id: traceId,
          toolName,
          args: rawArgs,
          status: "error",
          summary: "Perangkat tidak ditemukan",
          durationMs: Date.now() - startedAt,
        });
        return {
          ok: false,
          data: {
            error:
              "Perangkat tidak ditemukan. Panggil list_network_devices untuk melihat daftar perangkat terdaftar.",
          },
        };
      }

      if (device.protocol !== "ssh") {
        return {
          ok: false,
          data: {
            error: `Perangkat '${device.name}' bertipe manual sehingga tidak mendukung eksekusi SSH otomatis.`,
          },
        };
      }

      if (isRestrictedNetworkTarget(device.host)) {
        pushTrace({
          id: traceId,
          toolName,
          args: rawArgs,
          status: "blocked",
          summary: `Target host ${device.host} diblokir`,
          durationMs: Date.now() - startedAt,
        });
        return {
          ok: false,
          data: { error: `Host '${device.host}' diblokir oleh kebijakan keamanan jaringan.` },
        };
      }

      const rawCmds = Array.isArray(rawArgs.commands)
        ? (rawArgs.commands as string[])
        : typeof rawArgs.commands === "string"
        ? rawArgs.commands
        : typeof rawArgs.command === "string"
        ? rawArgs.command
        : [];
      const classification = classifyNetworkCommands(rawCmds, device.vendor);
      if (classification.commands.length === 0) {
        return { ok: false, data: { error: "Daftar perintah CLI tidak boleh kosong." } };
      }

      // Enforce execution policy
      if (
        ctx.executionPolicy === "read_only_only" &&
        classification.riskLevel !== "read_only"
      ) {
        pushTrace({
          id: traceId,
          toolName,
          args: rawArgs,
          status: "blocked",
          summary: `Diblokir kebijakan Read-Only (${device.name})`,
          outputPreview: classification.commands.join("\n"),
          durationMs: Date.now() - startedAt,
        });
        return {
          ok: false,
          data: {
            status: "blocked_by_policy",
            riskLevel: classification.riskLevel,
            reasons: classification.reasons,
            commands: classification.commands,
            error:
              "Kebijakan AI saat ini berada di mode Read-Only. Berikan perintah CLI sebagai saran teks agar Administrator bisa mengecek dan mengeksekusi secara manual.",
          },
        };
      }

      const needsInteractiveApproval =
        classification.riskLevel === "critical" ||
        (ctx.executionPolicy === "approval_for_config" &&
          classification.riskLevel === "configuration");

      if (needsInteractiveApproval) {
        const pending: AiPendingCommandAction = {
          id: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          deviceId: device.id,
          deviceName: device.name,
          host: device.host,
          port: device.port,
          vendor: device.vendor,
          commands: classification.commands,
          riskLevel: classification.riskLevel,
          reasons: classification.reasons,
          purpose: typeof rawArgs.reason === "string" ? rawArgs.reason : undefined,
        };
        ctx.pendingApprovals.push(pending);

        pushTrace({
          id: traceId,
          toolName,
          args: rawArgs,
          status: "approval_required",
          summary: `Menunggu konfirmasi Admin untuk eksekusi ${classification.riskLevel} ke ${device.name}`,
          outputPreview: classification.commands.join("\n"),
          durationMs: Date.now() - startedAt,
        });

        return {
          ok: true,
          data: {
            status: "approval_required",
            approvalId: pending.id,
            device: { id: device.id, name: device.name, host: device.host, vendor: device.vendor },
            riskLevel: classification.riskLevel,
            reasons: classification.reasons,
            commands: classification.commands,
            message:
              "Perintah menyentuh konfigurasi atau tindakan kritis sehingga membutuhkan klik persetujuan Administrator pada tombol konfirmasi di UI.",
          },
        };
      }

      // Safe to execute directly (read-only OR configuration when policy allows non-critical auto)
      const execResult = await executeDeviceCommandsViaSsh(device, classification.commands, {
        connectTimeoutMs: 10000,
        timeoutMs: 25000,
      });

      recordActivity({
        nama_lengkap: ctx.adminUser.nama,
        email: ctx.adminUser.email,
        ip_address: ctx.clientIp,
        tipe: "AI_NETWORK_EXEC",
        aktifitas: `AI SSH [${classification.riskLevel}] ke ${device.name} (${device.host})`,
        detail: `Perintah (${execResult.durationMs}ms): ${execResult.commandsExecuted.join(" ; ")}`,
        user_agent: ctx.userAgent,
      }).catch(() => {});

      const trimmedOut = truncateText(execResult.output, 7000);
      pushTrace({
        id: traceId,
        toolName,
        args: rawArgs,
        status: "success",
        summary: `Eksekusi SSH ke ${device.name} (${execResult.durationMs} ms)`,
        outputPreview: trimmedOut.slice(0, 1200),
        durationMs: execResult.durationMs,
      });

      return {
        ok: true,
        data: {
          status: "executed",
          device: { id: device.id, name: device.name, host: device.host, vendor: device.vendor },
          execMode: execResult.execMode,
          commandsExecuted: execResult.commandsExecuted,
          durationMs: execResult.durationMs,
          output: trimmedOut,
        },
      };
    }

    if (toolName === "ping_network_target") {
      const rawTarget = String(rawArgs.target || "").trim();
      if (!rawTarget) {
        return { ok: false, data: { error: "Parameter target ping wajib diisi." } };
      }

      // Also check if target matches an existing ICMP monitor by site/name
      let resolvedIp = rawTarget;
      let matchedName: string | null = null;
      const monitors = await prisma.icmpMonitor.findMany({
        take: 200,
        orderBy: { name: "asc" },
      });
      const q = rawTarget.toLowerCase();
      const matched =
        monitors.find((m) => m.ip_address === rawTarget || m.name.toLowerCase() === q) ||
        monitors.find((m) => m.name.toLowerCase().includes(q));
      if (matched) {
        resolvedIp = matched.ip_address;
        matchedName = matched.name;
      }

      const pingRes = await pingHost(resolvedIp);

      recordActivity({
        nama_lengkap: ctx.adminUser.nama,
        email: ctx.adminUser.email,
        ip_address: ctx.clientIp,
        tipe: "AI_NETWORK_EXEC",
        aktifitas: `AI ICMP Ping ke ${resolvedIp}${matchedName ? ` (${matchedName})` : ""}`,
        detail: `Status: ${pingRes.status}${pingRes.latency_ms !== null ? `, Latency: ${pingRes.latency_ms}ms` : ""} — ${pingRes.msg}`,
        user_agent: ctx.userAgent,
      }).catch(() => {});

      pushTrace({
        id: traceId,
        toolName,
        args: rawArgs,
        status: "success",
        summary: `Ping ${resolvedIp}: ${pingRes.status}${pingRes.latency_ms !== null ? ` (${pingRes.latency_ms} ms)` : ""}`,
        outputPreview: pingRes.msg,
        durationMs: Date.now() - startedAt,
      });

      return {
        ok: true,
        data: {
          requestedTarget: rawTarget,
          resolvedIp,
          matchedMonitorName: matchedName,
          ...pingRes,
        },
      };
    }

    if (toolName === "get_actis_operational_summary") {
      const [
        totalSites,
        activeSites,
        totalOrders,
        activeQueueOrders,
        totalMonitors,
        upMonitors,
        downMonitors,
        totalDevices,
        sshDevices,
        totalInventoryItems,
        recentDocs,
      ] = await Promise.all([
        prisma.popSite.count(),
        prisma.popSite.count({ where: { status_layanan: "Active" } }),
        prisma.popSiteOrder.count(),
        prisma.popSiteOrder.count({
          where: { status: { in: ["Antrian Aktivasi", "In Progress", "Pending Issue"] } },
        }),
        prisma.icmpMonitor.count(),
        prisma.icmpMonitor.count({ where: { status: "UP" } }),
        prisma.icmpMonitor.findMany({
          where: { status: "DOWN" },
          select: { name: true, ip_address: true, kategori: true, last_checked_at: true },
          take: 15,
        }),
        prisma.networkDevice.count(),
        prisma.networkDevice.count({ where: { protocol: "ssh" } }),
        prisma.inventoryItem.count({ where: { is_active: true } }),
        prisma.sharedDocumentEntry.findMany({
          select: { key: true, updated_at: true, updated_by: true },
        }),
      ]);

      pushTrace({
        id: traceId,
        toolName,
        args: rawArgs,
        status: "success",
        summary: `Ringkasan live ACTIS dimuat (${totalSites} site, ${downMonitors.length} DOWN)`,
        durationMs: Date.now() - startedAt,
      });

      return {
        ok: true,
        data: {
          sites: { total: totalSites, active: activeSites },
          orders: { total: totalOrders, activeQueue: activeQueueOrders },
          icmpMonitoring: {
            total: totalMonitors,
            up: upMonitors,
            downCount: downMonitors.length,
            downTargets: downMonitors,
          },
          networkDevices: { total: totalDevices, sshReady: sshDevices },
          inventoryActiveItems: totalInventoryItems,
          sharedDocumentCollections: recentDocs.length,
        },
      };
    }

    if (toolName === "get_device_backup_history") {
      const device = await resolveRegisteredDevice(rawArgs);
      if (!device) {
        pushTrace({
          id: traceId,
          toolName,
          args: rawArgs,
          status: "error",
          summary: "Perangkat tidak ditemukan",
          durationMs: Date.now() - startedAt,
        });
        return { ok: false, data: { error: "Perangkat tidak ditemukan di Backup Config." } };
      }

      const history = await prisma.networkConfigBackup.findMany({
        where: { device_id: device.id },
        orderBy: { created_at: "desc" },
        take: 10,
        select: {
          id: true,
          backup_type: true,
          status: true,
          line_count: true,
          size_bytes: true,
          changed_from_prev: true,
          diff_added: true,
          diff_removed: true,
          command_used: true,
          error_message: true,
          triggered_by: true,
          created_at: true,
        },
      });

      pushTrace({
        id: traceId,
        toolName,
        args: rawArgs,
        status: "success",
        summary: `Riwayat backup ${device.name}: ${history.length} snapshot`,
        durationMs: Date.now() - startedAt,
      });

      return {
        ok: true,
        data: {
          device: { id: device.id, name: device.name, host: device.host, vendor: device.vendor },
          totalReturned: history.length,
          history,
        },
      };
    }

    if (toolName === "pull_device_backup") {
      const device = await resolveRegisteredDevice(rawArgs);
      if (!device) {
        pushTrace({
          id: traceId,
          toolName,
          args: rawArgs,
          status: "error",
          summary: "Perangkat tidak ditemukan",
          durationMs: Date.now() - startedAt,
        });
        return { ok: false, data: { error: "Perangkat tidak ditemukan di Backup Config." } };
      }

      if (isRestrictedNetworkTarget(device.host)) {
        return {
          ok: false,
          data: { error: `Host '${device.host}' diblokir oleh kebijakan keamanan jaringan.` },
        };
      }

      const backupRes = await runBackupForDevice(device.id, {
        backupType: "manual",
        triggeredBy: `AI (${ctx.adminUser.nama})`,
      });

      recordActivity({
        nama_lengkap: ctx.adminUser.nama,
        email: ctx.adminUser.email,
        ip_address: ctx.clientIp,
        tipe: "AI_NETWORK_EXEC",
        aktifitas: `AI Tarik Backup Config: ${device.name} (${device.host})`,
        detail: backupRes.success
          ? `Backup sukses (${backupRes.backup?.line_count || 0} baris)`
          : `Gagal: ${backupRes.error || "Unknown"}`,
        user_agent: ctx.userAgent,
      }).catch(() => {});

      pushTrace({
        id: traceId,
        toolName,
        args: rawArgs,
        status: backupRes.success ? "success" : "error",
        summary: backupRes.success
          ? `Backup tersimpan: ${device.name} (${backupRes.backup?.line_count || 0} baris)`
          : `Backup gagal: ${backupRes.error || "Error"}`,
        durationMs: Date.now() - startedAt,
      });

      return {
        ok: backupRes.success,
        data: {
          device: { id: device.id, name: device.name, host: device.host, vendor: device.vendor },
          ...backupRes,
          backup: backupRes.backup
            ? {
                id: backupRes.backup.id,
                line_count: backupRes.backup.line_count,
                size_bytes: backupRes.backup.size_bytes,
                changed_from_prev: backupRes.backup.changed_from_prev,
                diff_added: backupRes.backup.diff_added,
                diff_removed: backupRes.backup.diff_removed,
                created_at: backupRes.backup.created_at,
              }
            : undefined,
        },
      };
    }

    if (toolName === "create_network_device") {
      const name = String(rawArgs.name || "").trim();
      const host = String(rawArgs.host || "").trim();
      const vendor = String(rawArgs.vendor || "mikrotik").toLowerCase().trim();
      const port = Math.min(65535, Math.max(1, Number(rawArgs.port) || 22));
      const protocol = rawArgs.protocol === "manual" ? "manual" : "ssh";

      if (!name || !host) {
        return { ok: false, data: { error: "Nama perangkat dan IP/Host wajib diisi." } };
      }
      if (isRestrictedNetworkTarget(host)) {
        return {
          ok: false,
          data: { error: `Host '${host}' ditolak oleh keamanan SSRF.` },
        };
      }

      const pending: AiPendingCommandAction = {
        id: `pending-dev-create-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actionType: "device_create",
        deviceId: "new",
        deviceName: name,
        host,
        port,
        vendor,
        commands: [`CREATE NetworkDevice: ${name} (${vendor.toUpperCase()} ${host}:${port})`],
        riskLevel: "configuration",
        reasons: ["Menambahkan perangkat baru ke menu Backup Config ACTIS."],
        purpose: typeof rawArgs.reason === "string" ? rawArgs.reason : undefined,
        devicePayload: {
          name,
          host,
          port,
          vendor,
          platform: rawArgs.platform ? String(rawArgs.platform).trim() : null,
          device_group: rawArgs.device_group ? String(rawArgs.device_group).trim() : null,
          protocol,
          username: rawArgs.username ? String(rawArgs.username).trim() : null,
          custom_command: rawArgs.custom_command ? String(rawArgs.custom_command).trim() : null,
        },
      };
      ctx.pendingApprovals.push(pending);

      pushTrace({
        id: traceId,
        toolName,
        args: rawArgs,
        status: "approval_required",
        summary: `Menunggu konfirmasi simpan perangkat baru: ${name}`,
        durationMs: Date.now() - startedAt,
      });

      return {
        ok: true,
        data: {
          status: "approval_required",
          approvalId: pending.id,
          devicePayload: pending.devicePayload,
          message:
            "Kartu konfirmasi tambah perangkat sudah ditampilkan di UI agar Administrator dapat meninjau field dan mengisi password SSH secara aman.",
        },
      };
    }

    if (toolName === "update_network_device") {
      const device = await resolveRegisteredDevice(rawArgs);
      if (!device) {
        return { ok: false, data: { error: "Perangkat yang akan diubah tidak ditemukan." } };
      }

      const nextHost =
        typeof rawArgs.host === "string" && rawArgs.host.trim()
          ? rawArgs.host.trim()
          : device.host;
      if (isRestrictedNetworkTarget(nextHost)) {
        return {
          ok: false,
          data: { error: `Host '${nextHost}' ditolak oleh keamanan SSRF.` },
        };
      }

      const payload: AiPendingDevicePayload = {
        id: device.id,
        name:
          typeof rawArgs.name === "string" && rawArgs.name.trim()
            ? rawArgs.name.trim()
            : device.name,
        host: nextHost,
        port:
          rawArgs.port !== undefined && Number(rawArgs.port) > 0
            ? Math.min(65535, Math.max(1, Number(rawArgs.port)))
            : device.port,
        vendor:
          typeof rawArgs.vendor === "string" && rawArgs.vendor.trim()
            ? rawArgs.vendor.toLowerCase().trim()
            : device.vendor,
        platform:
          typeof rawArgs.platform === "string"
            ? rawArgs.platform.trim() || null
            : device.platform,
        device_group:
          typeof rawArgs.device_group === "string"
            ? rawArgs.device_group.trim() || null
            : device.device_group,
        protocol: device.protocol === "manual" ? "manual" : "ssh",
        username:
          typeof rawArgs.username === "string" && rawArgs.username.trim()
            ? rawArgs.username.trim()
            : device.username,
        custom_command:
          typeof rawArgs.custom_command === "string"
            ? rawArgs.custom_command.trim() || null
            : device.custom_command,
      };

      const pending: AiPendingCommandAction = {
        id: `pending-dev-upd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actionType: "device_update",
        deviceId: device.id,
        deviceName: payload.name,
        host: payload.host,
        port: payload.port,
        vendor: payload.vendor,
        commands: [`UPDATE NetworkDevice ${device.name}: ${payload.name} (${payload.host}:${payload.port})`],
        riskLevel: "configuration",
        reasons: ["Memperbarui data perangkat terdaftar di menu Backup Config ACTIS."],
        purpose: typeof rawArgs.reason === "string" ? rawArgs.reason : undefined,
        devicePayload: payload,
      };
      ctx.pendingApprovals.push(pending);

      pushTrace({
        id: traceId,
        toolName,
        args: rawArgs,
        status: "approval_required",
        summary: `Menunggu konfirmasi update perangkat: ${device.name}`,
        durationMs: Date.now() - startedAt,
      });

      return {
        ok: true,
        data: {
          status: "approval_required",
          approvalId: pending.id,
          devicePayload: pending.devicePayload,
          message:
            "Kartu konfirmasi update perangkat sudah ditampilkan di UI agar Administrator dapat meninjau perubahan sebelum disimpan.",
        },
      };
    }

    if (toolName === "create_document_file") {
      const { normalizeAiFileFormat, saveAiGeneratedFile } = await import(
        "@/lib/aiFileGenerator"
      );
      const format = normalizeAiFileFormat(rawArgs.format);
      const title = String(rawArgs.title || "Dokumen ACTIS AI").trim().slice(0, 140);
      const filename = typeof rawArgs.filename === "string" ? rawArgs.filename : title;
      const subtitle = typeof rawArgs.subtitle === "string" ? rawArgs.subtitle : undefined;
      const sections = Array.isArray(rawArgs.sections)
        ? (rawArgs.sections as AiDocumentSection[])
        : undefined;
      const slides = Array.isArray(rawArgs.slides)
        ? (rawArgs.slides as AiPresentationSlide[])
        : undefined;
      const sheets = Array.isArray(rawArgs.sheets)
        ? (rawArgs.sheets as AiSpreadsheetSheet[])
        : undefined;
      const rawContent =
        typeof rawArgs.raw_content === "string" ? rawArgs.raw_content : undefined;

      const fileMeta = await saveAiGeneratedFile({
        userId: ctx.adminUser.id,
        sessionId: ctx.sessionId || null,
        spec: {
          format,
          filename,
          title,
          subtitle,
          author: ctx.adminUser.nama,
          description: subtitle || `Dokumen ${format.toUpperCase()} dibuat oleh ACTIS AI`,
          sections,
          slides,
          sheets,
          rawContent,
        },
      });

      ctx.generatedFiles.push(fileMeta);
      recordActivity({
        nama_lengkap: ctx.adminUser.nama,
        email: ctx.adminUser.email,
        ip_address: ctx.clientIp,
        tipe: "AI_NETWORK_EXEC",
        aktifitas: `AI Membuat File: ${fileMeta.filename}`,
        detail: `Format=${fileMeta.format.toUpperCase()}, Size=${fileMeta.sizeBytes} bytes`,
        user_agent: ctx.userAgent,
      }).catch(() => {});

      pushTrace({
        id: traceId,
        toolName,
        args: { format, title, filename },
        status: "success",
        summary: `File siap diunduh: ${fileMeta.filename} (${Math.max(1, Math.round(fileMeta.sizeBytes / 1024))} KB)`,
        durationMs: Date.now() - startedAt,
      });

      return {
        ok: true,
        data: {
          status: "file_created",
          file: fileMeta,
          message: `File '${fileMeta.filename}' berhasil dibuat dan kartu unduhan sudah ditampilkan di bawah balasan chat.`,
        },
      };
    }

    if (toolName === "export_actis_data") {
      const [
        { normalizeAiFileFormat },
        { ACTIS_EXPORT_DATASETS, exportActisDatasetToFile, normalizeExportDataset },
      ] = await Promise.all([
        import("@/lib/aiFileGenerator"),
        import("@/lib/aiDataExporter"),
      ]);
      const dataset = normalizeExportDataset(rawArgs.dataset);
      if (!dataset) {
        return {
          ok: false,
          data: {
            error: `Dataset '${rawArgs.dataset}' tidak dikenali. Pilih salah satu: ${ACTIS_EXPORT_DATASETS.join(", ")}.`,
          },
        };
      }
      const format = normalizeAiFileFormat(rawArgs.format || "xlsx");
      const exported = await exportActisDatasetToFile({
        dataset,
        format,
        userId: ctx.adminUser.id,
        authorName: ctx.adminUser.nama,
        sessionId: ctx.sessionId || null,
        customTitle: typeof rawArgs.title === "string" ? rawArgs.title : undefined,
        filename: typeof rawArgs.filename === "string" ? rawArgs.filename : undefined,
        statusFilter:
          typeof rawArgs.status_filter === "string" ? rawArgs.status_filter : undefined,
        search: typeof rawArgs.search === "string" ? rawArgs.search : undefined,
        limit: rawArgs.limit !== undefined ? Number(rawArgs.limit) : undefined,
      });

      ctx.generatedFiles.push(exported.file);
      recordActivity({
        nama_lengkap: ctx.adminUser.nama,
        email: ctx.adminUser.email,
        ip_address: ctx.clientIp,
        tipe: "AI_NETWORK_EXEC",
        aktifitas: `AI Export Data (${dataset}): ${exported.file.filename}`,
        detail: `${exported.rowCount} baris, ${exported.sheetCount} sheet, ${exported.file.sizeBytes} bytes`,
        user_agent: ctx.userAgent,
      }).catch(() => {});

      pushTrace({
        id: traceId,
        toolName,
        args: { dataset, format, status_filter: rawArgs.status_filter, search: rawArgs.search },
        status: "success",
        summary: `Export selesai: ${exported.file.filename} (${exported.rowCount} baris)`,
        durationMs: Date.now() - startedAt,
      });

      return {
        ok: true,
        data: {
          status: "file_created",
          dataset,
          rowCount: exported.rowCount,
          sheetCount: exported.sheetCount,
          file: exported.file,
          message: `Data live '${dataset}' (${exported.rowCount} baris) berhasil diekspor ke '${exported.file.filename}'. Tombol unduh sudah tersedia di bawah balasan chat.`,
        },
      };
    }

    if (toolName === "capture_webapp_screenshot") {
      const route = String(rawArgs.route || "").trim();
      const { captureAndSaveActisScreenshot } = await import(
        "@/lib/aiScreenshotService"
      );
      const captured = await captureAndSaveActisScreenshot({
        userId: ctx.adminUser.id,
        sessionId: ctx.sessionId || null,
        route,
        sessionCookie: ctx.sessionCookie,
        caption: typeof rawArgs.caption === "string" ? rawArgs.caption : undefined,
        filename: typeof rawArgs.filename === "string" ? rawArgs.filename : undefined,
        fullPage: rawArgs.full_page === true,
        waitMs: rawArgs.wait_ms !== undefined ? Number(rawArgs.wait_ms) : undefined,
      });

      ctx.generatedFiles.push(captured.file);
      recordActivity({
        nama_lengkap: ctx.adminUser.nama,
        email: ctx.adminUser.email,
        ip_address: ctx.clientIp,
        tipe: "AI_NETWORK_EXEC",
        aktifitas: `AI Screenshot Halaman: ${captured.route}`,
        detail: `${captured.file.filename} (${captured.width}x${captured.height}px, ${captured.file.sizeBytes} bytes)`,
        user_agent: ctx.userAgent,
      }).catch(() => {});

      pushTrace({
        id: traceId,
        toolName,
        args: { route: captured.route, full_page: rawArgs.full_page === true },
        status: "success",
        summary: `Screenshot ${captured.route} siap (${captured.width}x${captured.height}px)`,
        durationMs: Date.now() - startedAt,
      });

      return {
        ok: true,
        data: {
          status: "screenshot_captured",
          file_id: captured.file.id,
          filename: captured.file.filename,
          route: captured.route,
          caption: captured.caption,
          width: captured.width,
          height: captured.height,
          downloadUrl: captured.file.downloadUrl,
          message: `Screenshot live '${captured.route}' berhasil diambil dan sudah ditampilkan di chat. Untuk menyematkannya ke file Word/PPT/PDF, kirim \`images: [{ file_id: "${captured.file.id}", caption: "${captured.caption}" }]\` pada sections[] atau slides[] di tool create_document_file.`,
        },
      };
    }

    pushTrace({
      id: traceId,
      toolName,
      args: rawArgs,
      status: "error",
      summary: `Tool tidak dikenal: ${toolName}`,
      durationMs: Date.now() - startedAt,
    });
    return { ok: false, data: { error: `Tool '${toolName}' tidak dikenali.` } };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan eksekusi tool.";
    pushTrace({
      id: traceId,
      toolName,
      args: rawArgs,
      status: "error",
      summary: message.slice(0, 120),
      outputPreview: message,
      durationMs: Date.now() - startedAt,
    });
    return { ok: false, data: { error: message } };
  }
}
