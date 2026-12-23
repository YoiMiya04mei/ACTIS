import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getRequestClientIp, requireAuth } from "@/lib/security";
import { isRestrictedNetworkTarget } from "@/lib/networkSafety";
import { serializeDeviceSafe } from "@/lib/backupSerializer";
import { getBackupGlobalSettings } from "@/lib/backupSchedulerService";
import {
  executeDeviceCommandsViaSsh,
  testDeviceSshConnection,
} from "@/lib/networkSshService";
import { classifyNetworkCommands } from "@/lib/aiCommandClassifier";
import { getResolvedServerAiConfig } from "@/lib/aiSettingsStore";
import { pingHost } from "@/lib/icmpMonitorService";
import { parseUserAgent, recordActivity } from "@/lib/activityLogService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const [devices, globalSettings, recentExecLogs] = await Promise.all([
      prisma.networkDevice.findMany({
        include: {
          pop_site: { select: { id: true, site_id: true, nama_pic: true } },
          _count: { select: { backups: true } },
        },
        orderBy: { name: "asc" },
      }),
      getBackupGlobalSettings().catch(() => null),
      prisma.appActivityLog.findMany({
        where: { tipe: "AI_NETWORK_EXEC" },
        orderBy: { created_at: "desc" },
        take: 15,
      }),
    ]);

    return NextResponse.json(
      {
        success: true,
        devices: devices.map((d) => serializeDeviceSafe(d, globalSettings)),
        recentLogs: recentExecLogs,
      },
      { headers: NO_CACHE }
    );
  } catch (err: unknown) {
    console.error("GET /api/ai/execute-device error:", err);
    return NextResponse.json(
      { success: false, error: "Gagal mengambil daftar perangkat network." },
      { status: 500, headers: NO_CACHE }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  const limit = checkRateLimit(`ai-exec:${auth.user.id}`, 40, 60);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: `Rate limit eksekusi perangkat tercapai. Tunggu ${limit.retryAfter || 10} detik.`,
      },
      { status: 429, headers: NO_CACHE }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Payload JSON tidak valid." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const clientIp = getRequestClientIp(request);
    const userAgent = parseUserAgent(request.headers.get("user-agent"));
    const action = typeof body.action === "string" ? body.action : "exec";

    if (action === "ping") {
      const target = typeof body.target === "string" ? body.target.trim() : "";
      if (!target) {
        return NextResponse.json(
          { success: false, error: "Target IP atau hostname wajib diisi." },
          { status: 400, headers: NO_CACHE }
        );
      }
      const res = await pingHost(target);
      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email,
        ip_address: clientIp,
        tipe: "AI_NETWORK_EXEC",
        aktifitas: `AI Console ICMP Ping ke ${target}`,
        detail: `${res.status}${res.latency_ms !== null ? ` (${res.latency_ms}ms)` : ""} — ${res.msg}`,
        user_agent: userAgent,
      }).catch(() => {});

      return NextResponse.json({ success: true, data: res }, { headers: NO_CACHE });
    }

    const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
    if (!deviceId) {
      return NextResponse.json(
        { success: false, error: "Pilih perangkat network target terlebih dahulu." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const device = await prisma.networkDevice.findUnique({ where: { id: deviceId } });
    if (!device) {
      return NextResponse.json(
        { success: false, error: "Perangkat tidak ditemukan di Backup Config." },
        { status: 404, headers: NO_CACHE }
      );
    }

    if (device.protocol !== "ssh") {
      return NextResponse.json(
        {
          success: false,
          error: `Perangkat '${device.name}' bertipe manual dan belum dikonfigurasi untuk koneksi SSH.`,
        },
        { status: 400, headers: NO_CACHE }
      );
    }

    if (isRestrictedNetworkTarget(device.host)) {
      return NextResponse.json(
        {
          success: false,
          error: `Target host '${device.host}' ditolak oleh keamanan SSRF.`,
        },
        { status: 400, headers: NO_CACHE }
      );
    }

    if (action === "test_ssh") {
      const testRes = await testDeviceSshConnection(device);
      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email,
        ip_address: clientIp,
        tipe: "AI_NETWORK_EXEC",
        aktifitas: `AI Console Test SSH ke ${device.name} (${device.host})`,
        detail: testRes.message,
        user_agent: userAgent,
      }).catch(() => {});

      return NextResponse.json({ success: true, data: testRes }, { headers: NO_CACHE });
    }

    // Command execution
    const rawCommands: string | string[] = Array.isArray(body.commands)
      ? body.commands
      : typeof body.command === "string"
      ? body.command
      : [];

    const classification = classifyNetworkCommands(rawCommands, device.vendor);
    if (classification.commands.length === 0) {
      return NextResponse.json(
        { success: false, error: "Masukkan minimal 1 perintah CLI." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const aiConfig = await getResolvedServerAiConfig();
    if (
      aiConfig.executionPolicy === "read_only_only" &&
      classification.riskLevel !== "read_only"
    ) {
      return NextResponse.json(
        {
          success: false,
          code: "READ_ONLY_POLICY",
          riskLevel: classification.riskLevel,
          reasons: classification.reasons,
          error:
            "Kebijakan AI saat ini diset ke Mode Read-Only. Ubah Kebijakan Eksekusi pada Pengaturan AI jika ingin mengizinkan eksekusi perintah perubahan konfigurasi.",
        },
        { status: 403, headers: NO_CACHE }
      );
    }

    if (classification.riskLevel !== "read_only" && body.confirmed !== true) {
      return NextResponse.json(
        {
          success: false,
          code: "CONFIRMATION_REQUIRED",
          riskLevel: classification.riskLevel,
          reasons: classification.reasons,
          commands: classification.commands,
          error:
            "Perintah ini mengubah konfigurasi atau berdampak kritis. Konfirmasikan eksekusi terlebih dahulu.",
        },
        { status: 409, headers: NO_CACHE }
      );
    }

    const result = await executeDeviceCommandsViaSsh(device, classification.commands, {
      timeoutMs: 60000,
    });

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: clientIp,
      tipe: "AI_NETWORK_EXEC",
      aktifitas: `Eksekusi CLI [${classification.riskLevel}] pada ${device.name} (${device.host})`,
      detail: `${result.commandsExecuted.join(" ; ")} (${result.durationMs}ms)`,
      user_agent: userAgent,
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        data: {
          device: {
            id: device.id,
            name: device.name,
            host: device.host,
            port: device.port,
            vendor: device.vendor,
          },
          riskLevel: classification.riskLevel,
          ...result,
        },
      },
      { headers: NO_CACHE }
    );
  } catch (err: unknown) {
    console.error("POST /api/ai/execute-device error:", err);
    const message =
      err instanceof Error ? err.message : "Gagal mengeksekusi perintah ke perangkat.";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500, headers: NO_CACHE }
    );
  }
}
