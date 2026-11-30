import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/security";
import { getActivityLogs, parseUserAgent, recordActivity } from "@/lib/activityLogService";
import {
  extractClientIpForWhitelist,
  getLoginIpWhitelistConfig,
  isEmergencyIpWhitelistBypassed,
  saveLoginIpWhitelistConfig,
  type SaveLoginIpWhitelistInput,
} from "@/lib/ipWhitelistService";
import { evaluateIpAgainstWhitelist, parseBulkWhitelistInput } from "@/lib/ipWhitelistUtils";

export const dynamic = "force-dynamic";

const NO_CACHE = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const [config, detected, blockedResult] = await Promise.all([
      getLoginIpWhitelistConfig(),
      Promise.resolve(extractClientIpForWhitelist(request)),
      getActivityLogs({
        search: "Whitelist IP",
        tipe: "LOGIN_FAILED",
        limit: 25,
        page: 1,
      }),
    ]);

    return NextResponse.json(
      {
        success: true,
        config,
        currentClientIp: detected.ip,
        detectedSource: detected.source,
        emergencyBypassActive: isEmergencyIpWhitelistBypassed(),
        currentIpEvaluation: evaluateIpAgainstWhitelist(detected.ip, config),
        blockedAttempts: blockedResult.logs,
      },
      { headers: NO_CACHE }
    );
  } catch (err: any) {
    console.error("GET /api/settings/ip-whitelist error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat pengaturan Whitelist IP." },
      { status: 500, headers: NO_CACHE }
    );
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as SaveLoginIpWhitelistInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Payload pengaturan Whitelist IP tidak valid." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const detected = extractClientIpForWhitelist(request);
    const updated = await saveLoginIpWhitelistConfig(body, auth.user.nama, detected.ip);

    const userAgent = parseUserAgent(request.headers.get("user-agent"));
    const activeCount = updated.entries.filter((e) => e.enabled).length;

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: detected.ip || "127.0.0.1",
      tipe: "SETTING_UPDATE",
      aktifitas: `Memperbarui Whitelist IP Login (${updated.enabled ? "Aktif" : "Nonaktif"}, ${activeCount} IP aktif)`,
      detail: `BypassAdmin=${updated.bypassAdmin ? "Ya" : "Tidak"} | PortalRequestBarang=${updated.applyToRequestBarang ? "Ya" : "Tidak"}`,
      user_agent: userAgent,
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        message: "Pengaturan Whitelist IP Login berhasil disimpan.",
        config: updated,
        currentClientIp: detected.ip,
        detectedSource: detected.source,
        currentIpEvaluation: evaluateIpAgainstWhitelist(detected.ip, updated),
      },
      { headers: NO_CACHE }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal menyimpan Whitelist IP." },
      { status: 400, headers: NO_CACHE }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      testIp?: string;
      rawText?: string;
      entriesOverride?: Array<{ cidrOrIp: string; label?: string; enabled?: boolean }>;
    } | null;

    if (body?.action === "test_ip") {
      const config = await getLoginIpWhitelistConfig();
      const targetConfig = Array.isArray(body.entriesOverride)
        ? {
            enabled: true,
            entries: body.entriesOverride.map((item, idx) => ({
              id: `sim-${idx}`,
              cidrOrIp: item.cidrOrIp,
              label: item.label || item.cidrOrIp,
              enabled: item.enabled !== false,
              createdAt: "",
            })),
          }
        : { ...config, enabled: true };

      const result = evaluateIpAgainstWhitelist(body.testIp, targetConfig);
      return NextResponse.json({ success: true, data: result }, { headers: NO_CACHE });
    }

    if (body?.action === "parse_bulk") {
      const parsed = parseBulkWhitelistInput(body.rawText || "");
      return NextResponse.json({ success: true, data: parsed }, { headers: NO_CACHE });
    }

    return NextResponse.json(
      { success: false, error: "Action tidak dikenali." },
      { status: 400, headers: NO_CACHE }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memproses aksi Whitelist IP." },
      { status: 400, headers: NO_CACHE }
    );
  }
}
