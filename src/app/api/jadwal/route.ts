import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getRequestClientIp, requireAuth } from "@/lib/security";
import { parseUserAgent, recordActivity } from "@/lib/activityLogService";
import {
  DEFAULT_JADWAL_2027,
  JADWAL_SETTING_KEY,
  sanitizeJadwalPayload,
} from "@/lib/jadwalData";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

/**
 * GET /api/jadwal
 * Terbuka untuk seluruh akun terautentikasi ACTIS (semua level role).
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: JADWAL_SETTING_KEY },
    });

    if (!row?.value) {
      return NextResponse.json(
        {
          success: true,
          data: DEFAULT_JADWAL_2027,
          canEdit: auth.user.role === "admin",
        },
        { headers: NO_CACHE }
      );
    }

    const parsed = JSON.parse(row.value);
    const data = sanitizeJadwalPayload({
      ...parsed,
      updatedAt: parsed?.updatedAt || row.updated_at.toISOString(),
    });

    return NextResponse.json(
      {
        success: true,
        data,
        canEdit: auth.user.role === "admin",
      },
      { headers: NO_CACHE }
    );
  } catch (err) {
    console.error("GET /api/jadwal error:", err);
    return NextResponse.json(
      {
        success: true,
        data: DEFAULT_JADWAL_2027,
        canEdit: auth.user.role === "admin",
      },
      { headers: NO_CACHE }
    );
  }
}

/**
 * PUT /api/jadwal
 * Hanya Administrator yang dapat menyimpan perubahan shift / nama anggota atau reset ke default Excel.
 */
export async function PUT(request: NextRequest) {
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

    const isReset = body.action === "reset_default";
    const sanitized = sanitizeJadwalPayload(
      isReset ? DEFAULT_JADWAL_2027 : body.data || body
    );
    const finalPayload = {
      ...sanitized,
      updatedAt: new Date().toISOString(),
      updatedBy: auth.user.nama,
    };

    await prisma.systemSetting.upsert({
      where: { key: JADWAL_SETTING_KEY },
      update: { value: JSON.stringify(finalPayload) },
      create: {
        key: JADWAL_SETTING_KEY,
        value: JSON.stringify(finalPayload),
      },
    });

    const clientIp = getRequestClientIp(request);
    const userAgent = parseUserAgent(request.headers.get("user-agent"));
    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: clientIp,
      tipe: "SETTING_UPDATE",
      aktifitas: isReset
        ? "Reset Jadwal 24 Jam ke default Excel 2027"
        : `Memperbarui Jadwal 24 Jam (${finalPayload.title})`,
      detail: `${finalPayload.groups.map((g) => `${g.label}:${g.member}`).join(", ")}`,
      user_agent: userAgent,
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        message: isReset
          ? "Jadwal berhasil dikembalikan ke default Excel 2027."
          : "Perubahan Jadwal 24 Jam berhasil disimpan.",
        data: finalPayload,
        canEdit: true,
      },
      { headers: NO_CACHE }
    );
  } catch (err: unknown) {
    console.error("PUT /api/jadwal error:", err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error ? err.message : "Gagal menyimpan jadwal.",
      },
      { status: 500, headers: NO_CACHE }
    );
  }
}
