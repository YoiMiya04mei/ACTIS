import { prisma } from "@/lib/prisma";
import { serializeDeviceSafe } from "@/lib/backupSerializer";
import { getBackupGlobalSettings } from "@/lib/backupSchedulerService";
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

export interface AiPendingCommandAction {
  id: string;
  deviceId: string;
  deviceName: string;
  host: string;
  port: number;
  vendor: string;
  commands: string[];
  riskLevel: CommandRiskLevel;
  reasons: string[];
  purpose?: string;
}

export interface AiToolExecutionContext {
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

      ctx.traces.push({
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
        ctx.traces.push({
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
        ctx.traces.push({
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

      ctx.traces.push({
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
        ctx.traces.push({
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
        ctx.traces.push({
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
        ctx.traces.push({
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

      const res = await testDeviceSshConnection(device);
      recordActivity({
        nama_lengkap: ctx.adminUser.nama,
        email: ctx.adminUser.email,
        ip_address: ctx.clientIp,
        tipe: "AI_NETWORK_EXEC",
        aktifitas: `AI Test SSH ke ${device.name} (${device.host}:${device.port})`,
        detail: `${res.message}`,
        user_agent: ctx.userAgent,
      }).catch(() => {});

      ctx.traces.push({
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
        ctx.traces.push({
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
        ctx.traces.push({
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
        ctx.traces.push({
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

        ctx.traces.push({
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
        timeoutMs: 45000,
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
      ctx.traces.push({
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

      ctx.traces.push({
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

      ctx.traces.push({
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

    ctx.traces.push({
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
    ctx.traces.push({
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
