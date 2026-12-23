import { NextRequest, NextResponse } from "next/server";
import { getRequestClientIp, requireAuth } from "@/lib/security";
import { recordActivity, parseUserAgent } from "@/lib/activityLogService";
import {
  AI_PROVIDER_PRESETS,
  getSafeAiSettings,
  saveAiSettings,
  updateAiExecutionPolicy,
  type AiExecutionPolicy,
  type AiProviderType,
} from "@/lib/aiSettingsStore";
import { testAiProviderConnection } from "@/lib/aiProviderService";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

function parseProvider(raw: unknown): AiProviderType {
  if (
    raw === "gemini" ||
    raw === "openai" ||
    raw === "openai_compatible" ||
    raw === "anthropic"
  ) {
    return raw;
  }
  return "gemini";
}

function parsePolicy(raw: unknown): AiExecutionPolicy {
  if (
    raw === "approval_for_config" ||
    raw === "read_only_only" ||
    raw === "allow_all_with_confirm_critical"
  ) {
    return raw;
  }
  return "approval_for_config";
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const [settings, deviceCount, sshDeviceCount] = await Promise.all([
      getSafeAiSettings(),
      prisma.networkDevice.count(),
      prisma.networkDevice.count({ where: { protocol: "ssh" } }),
    ]);

    return NextResponse.json(
      {
        success: true,
        settings,
        presets: AI_PROVIDER_PRESETS,
        deviceStats: {
          total: deviceCount,
          sshReady: sshDeviceCount,
        },
      },
      { headers: NO_CACHE }
    );
  } catch (err: unknown) {
    console.error("GET /api/ai/settings error:", err);
    return NextResponse.json(
      { success: false, error: "Gagal memuat konfigurasi ACTIS AI." },
      { status: 500, headers: NO_CACHE }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Payload JSON tidak valid." },
        { status: 400, headers: NO_CACHE }
      );
    }

    if (body.action === "test_connection") {
      const provider = parseProvider(body.provider);
      const model =
        typeof body.model === "string" && body.model.trim()
          ? body.model.trim()
          : AI_PROVIDER_PRESETS[provider].defaultModel;
      const result = await testAiProviderConnection({
        provider,
        model,
        baseUrl: typeof body.baseUrl === "string" ? body.baseUrl : undefined,
        apiKey: typeof body.apiKey === "string" ? body.apiKey : undefined,
      });

      return NextResponse.json(
        {
          success: true,
          message: `Koneksi AI (${result.provider} • ${result.model}) berhasil dalam ${result.durationMs} ms.`,
          data: result,
        },
        { headers: NO_CACHE }
      );
    }

    if (body.action === "update_policy") {
      const executionPolicy = parsePolicy(body.executionPolicy);
      const saved = await updateAiExecutionPolicy(executionPolicy, auth.user.nama);
      const clientIp = getRequestClientIp(request);
      const userAgent = parseUserAgent(request.headers.get("user-agent"));
      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email,
        ip_address: clientIp,
        tipe: "SETTING_UPDATE",
        aktifitas: `Mengubah mode eksekusi ACTIS AI ke '${saved.executionPolicy}'`,
        detail: `Provider=${saved.provider}, Model=${saved.model}`,
        user_agent: userAgent,
      }).catch(() => {});

      return NextResponse.json(
        {
          success: true,
          message: "Mode eksekusi AI diperbarui.",
          settings: saved,
        },
        { headers: NO_CACHE }
      );
    }

    const provider = parseProvider(body.provider);
    const executionPolicy = parsePolicy(body.executionPolicy);
    const saved = await saveAiSettings(
      {
        provider,
        enabled: body.enabled !== false,
        model: typeof body.model === "string" ? body.model : "",
        baseUrl: typeof body.baseUrl === "string" ? body.baseUrl : "",
        apiKey: typeof body.apiKey === "string" ? body.apiKey : undefined,
        clearApiKey: Boolean(body.clearApiKey),
        executionPolicy,
        customSystemNotes:
          typeof body.customSystemNotes === "string" ? body.customSystemNotes : "",
      },
      auth.user.nama
    );

    const clientIp = getRequestClientIp(request);
    const userAgent = parseUserAgent(request.headers.get("user-agent"));
    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: clientIp,
      tipe: "SETTING_UPDATE",
      aktifitas: `Memperbarui konfigurasi ACTIS AI Assistant (${saved.provider} • ${saved.model})`,
      detail: `Enabled=${saved.enabled}, Policy=${saved.executionPolicy}, HasKey=${saved.hasEffectiveApiKey}`,
      user_agent: userAgent,
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        message: "Pengaturan ACTIS AI berhasil disimpan.",
        settings: saved,
      },
      { headers: NO_CACHE }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal menyimpan pengaturan AI.";
    return NextResponse.json(
      { success: false, error: message },
      { status: 400, headers: NO_CACHE }
    );
  }
}

export async function PUT(request: NextRequest) {
  return POST(request);
}
