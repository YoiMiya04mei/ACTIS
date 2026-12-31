import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getRequestClientIp, requireAuth } from "@/lib/security";
import { parseUserAgent, recordActivity } from "@/lib/activityLogService";
import {
  applyShiftSwap,
  type JadwalSwapRecord,
  type JadwalSwapType,
} from "@/lib/jadwalData";
import {
  getStoredJadwal,
  getStoredJadwalSwaps,
  saveStoredJadwal,
  saveStoredJadwalSwaps,
} from "@/lib/jadwalSwapStore";
import { getResolvedJadwalWithOwners } from "@/lib/shiftGroupStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

function parseSwapType(raw: unknown): JadwalSwapType {
  return raw === "swap_off" ? "swap_off" : "swap_shift";
}

/**
 * GET /api/jadwal/swaps
 * Terbuka untuk semua level akun login agar transparan melihat pengajuan & riwayat tukar shift/libur.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const swaps = await getStoredJadwalSwaps();
    const pendingCount = swaps.filter((s) => s.status === "PENDING").length;
    return NextResponse.json(
      {
        success: true,
        swaps,
        pendingCount,
        isAdmin: auth.user.role === "admin",
      },
      { headers: NO_CACHE }
    );
  } catch (err) {
    console.error("GET /api/jadwal/swaps error:", err);
    return NextResponse.json(
      { success: false, error: "Gagal memuat riwayat tukar shift." },
      { status: 500, headers: NO_CACHE }
    );
  }
}

/**
 * POST /api/jadwal/swaps
 * Semua level akun dapat mengajukan tukar shift / jam shift maupun tukar libur.
 * Jika Administrator, langsung diterapkan & berstatus APPROVED (kecuali applyImmediately=false).
 */
export async function POST(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Payload JSON tidak valid." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const swapType = parseSwapType(body.swapType);
    const groupAId = String(body.groupAId || "").trim();
    const groupBId = String(body.groupBId || "").trim();
    const monthA = parseInt(String(body.monthA), 10);
    const dayA = parseInt(String(body.dayA), 10);
    const monthB = parseInt(String(body.monthB), 10);
    const dayB = parseInt(String(body.dayB), 10);
    const reason = String(body.reason || "").trim().slice(0, 240);

    const { schedule } = await getResolvedJadwalWithOwners();
    const grpA = schedule.groups.find((g) => g.id === groupAId);
    const grpB = schedule.groups.find((g) => g.id === groupBId);
    if (!grpA || !grpB) {
      return NextResponse.json(
        { success: false, error: "Pilih Group Pihak 1 dan Pihak 2 dengan benar." },
        { status: 400, headers: NO_CACHE }
      );
    }

    let swapResult;
    try {
      swapResult = applyShiftSwap(schedule, {
        groupAId,
        monthA,
        dayA,
        groupBId,
        monthB,
        dayB,
      });
    } catch (e) {
      return NextResponse.json(
        {
          success: false,
          error: e instanceof Error ? e.message : "Data pertukaran tidak valid.",
        },
        { status: 400, headers: NO_CACHE }
      );
    }

    if (swapResult.beforeA === swapResult.beforeB) {
      return NextResponse.json(
        {
          success: false,
          error: `Shift kedua pihak sama-sama '${swapResult.beforeA}' — tidak ada perubahan untuk ditukar.`,
        },
        { status: 400, headers: NO_CACHE }
      );
    }

    if (
      swapType === "swap_off" &&
      swapResult.beforeA !== "L" &&
      swapResult.beforeB !== "L"
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Untuk jenis Tukar Libur, minimal salah satu pihak harus berstatus LIBUR (L).",
        },
        { status: 400, headers: NO_CACHE }
      );
    }

    const isAdmin = auth.user.role === "admin";
    const applyNow = isAdmin && body.applyImmediately !== false;
    const nowIso = new Date().toISOString();

    const record: JadwalSwapRecord = {
      id: `swap-${crypto.randomUUID()}`,
      swapType,
      status: applyNow ? "APPROVED" : "PENDING",
      groupAId: grpA.id,
      groupALabel: grpA.label,
      memberA: grpA.member || grpA.label,
      monthA,
      dayA,
      shiftABefore: swapResult.beforeA,
      shiftAAfter: swapResult.afterA,
      groupBId: grpB.id,
      groupBLabel: grpB.label,
      memberB: grpB.member || grpB.label,
      monthB,
      dayB,
      shiftBBefore: swapResult.beforeB,
      shiftBAfter: swapResult.afterB,
      reason,
      requestedBy: auth.user.nama,
      requestedById: auth.user.id,
      requestedAt: nowIso,
      reviewedBy: applyNow ? auth.user.nama : null,
      reviewedAt: applyNow ? nowIso : null,
    };

    const existingSwaps = await getStoredJadwalSwaps();
    const updatedSwaps = await saveStoredJadwalSwaps([record, ...existingSwaps]);

    let updatedSchedule = schedule;
    if (applyNow) {
      await saveStoredJadwal({
        ...swapResult.nextSchedule,
        updatedAt: nowIso,
        updatedBy: auth.user.nama,
      });
      updatedSchedule = (await getResolvedJadwalWithOwners()).schedule;
    }

    const clientIp = getRequestClientIp(request);
    const userAgent = parseUserAgent(request.headers.get("user-agent"));
    const labelType = swapType === "swap_off" ? "Tukar Libur" : "Tukar Shift";
    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: clientIp,
      tipe: "SETTING_UPDATE",
      aktifitas: applyNow
        ? `${labelType} Diterapkan: ${record.memberA} (${dayA}/${monthA}) ↔ ${record.memberB} (${dayB}/${monthB})`
        : `Pengajuan ${labelType}: ${record.memberA} (${dayA}/${monthA}) ↔ ${record.memberB} (${dayB}/${monthB})`,
      detail: `${record.shiftABefore}->${record.shiftAAfter} | ${record.shiftBBefore}->${record.shiftBAfter}${reason ? ` | Alasan: ${reason}` : ""}`,
      user_agent: userAgent,
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        message: applyNow
          ? `${labelType} berhasil diterapkan langsung ke Jadwal.`
          : `Pengajuan ${labelType} berhasil dikirim dan menunggu persetujuan Administrator.`,
        swap: record,
        swaps: updatedSwaps,
        schedule: applyNow ? updatedSchedule : undefined,
      },
      { headers: NO_CACHE }
    );
  } catch (err) {
    console.error("POST /api/jadwal/swaps error:", err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Gagal memproses pertukaran shift.",
      },
      { status: 500, headers: NO_CACHE }
    );
  }
}

/**
 * PATCH /api/jadwal/swaps
 * Khusus Administrator: setujui (approve), tolak (reject), atau kembalikan (revert) pertukaran shift/libur.
 */
export async function PATCH(request: NextRequest) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => null);
    const swapId = typeof body?.id === "string" ? body.id.trim() : "";
    const action = typeof body?.action === "string" ? body.action.trim() : "";
    const reviewNote = String(body?.reviewNote || "").trim().slice(0, 200) || null;

    if (!swapId || !["approve", "reject", "revert"].includes(action)) {
      return NextResponse.json(
        { success: false, error: "ID pertukaran atau aksi tidak valid." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const swaps = await getStoredJadwalSwaps();
    const idx = swaps.findIndex((s) => s.id === swapId);
    if (idx === -1) {
      return NextResponse.json(
        { success: false, error: "Data pertukaran tidak ditemukan." },
        { status: 404, headers: NO_CACHE }
      );
    }

    const target = swaps[idx];
    const nowIso = new Date().toISOString();
    let updatedSchedule = await getStoredJadwal();
    let msg = "";

    if (action === "approve") {
      if (target.status !== "PENDING") {
        return NextResponse.json(
          { success: false, error: "Hanya pengajuan berstatus Menunggu yang dapat disetujui." },
          { status: 400, headers: NO_CACHE }
        );
      }
      const res = applyShiftSwap(updatedSchedule, {
        groupAId: target.groupAId,
        monthA: target.monthA,
        dayA: target.dayA,
        groupBId: target.groupBId,
        monthB: target.monthB,
        dayB: target.dayB,
      });
      await saveStoredJadwal({
        ...res.nextSchedule,
        updatedAt: nowIso,
        updatedBy: auth.user.nama,
      });
      updatedSchedule = (await getResolvedJadwalWithOwners()).schedule;
      swaps[idx] = {
        ...target,
        status: "APPROVED",
        shiftABefore: res.beforeA,
        shiftAAfter: res.afterA,
        shiftBBefore: res.beforeB,
        shiftBAfter: res.afterB,
        reviewedBy: auth.user.nama,
        reviewedAt: nowIso,
        reviewNote,
      };
      msg = `Pengajuan tukar ${target.memberA} ↔ ${target.memberB} disetujui & langsung diterapkan.`;
    } else if (action === "reject") {
      if (target.status !== "PENDING") {
        return NextResponse.json(
          { success: false, error: "Hanya pengajuan berstatus Menunggu yang dapat ditolak." },
          { status: 400, headers: NO_CACHE }
        );
      }
      swaps[idx] = {
        ...target,
        status: "REJECTED",
        reviewedBy: auth.user.nama,
        reviewedAt: nowIso,
        reviewNote,
      };
      msg = `Pengajuan tukar ${target.memberA} ↔ ${target.memberB} ditolak.`;
    } else if (action === "revert") {
      if (target.status !== "APPROVED") {
        return NextResponse.json(
          { success: false, error: "Hanya pertukaran yang sudah Disetujui yang dapat dikembalikan." },
          { status: 400, headers: NO_CACHE }
        );
      }
      const res = applyShiftSwap(updatedSchedule, {
        groupAId: target.groupAId,
        monthA: target.monthA,
        dayA: target.dayA,
        groupBId: target.groupBId,
        monthB: target.monthB,
        dayB: target.dayB,
      });
      await saveStoredJadwal({
        ...res.nextSchedule,
        updatedAt: nowIso,
        updatedBy: auth.user.nama,
      });
      updatedSchedule = (await getResolvedJadwalWithOwners()).schedule;
      swaps[idx] = {
        ...target,
        status: "REVERTED",
        reviewedBy: auth.user.nama,
        reviewedAt: nowIso,
        reviewNote: reviewNote || "Dikembalikan ke posisi semula",
      };
      msg = `Pertukaran ${target.memberA} ↔ ${target.memberB} berhasil dikembalikan ke posisi semula.`;
    }

    const updatedSwaps = await saveStoredJadwalSwaps(swaps);

    const clientIp = getRequestClientIp(request);
    const userAgent = parseUserAgent(request.headers.get("user-agent"));
    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: clientIp,
      tipe: "SETTING_UPDATE",
      aktifitas: `${action.toUpperCase()} Tukar Shift: ${target.memberA} ↔ ${target.memberB}`,
      detail: `${target.dayA}/${target.monthA} <-> ${target.dayB}/${target.monthB}`,
      user_agent: userAgent,
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        message: msg,
        swaps: updatedSwaps,
        schedule: action === "reject" ? undefined : updatedSchedule,
      },
      { headers: NO_CACHE }
    );
  } catch (err) {
    console.error("PATCH /api/jadwal/swaps error:", err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Gagal memperbarui status pertukaran.",
      },
      { status: 500, headers: NO_CACHE }
    );
  }
}

/**
 * DELETE /api/jadwal/swaps?id=...
 * Pemohon dapat membatalkan pengajuan PENDING miliknya; Admin dapat menghapus catatan PENDING/REJECTED.
 */
export async function DELETE(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const id = request.nextUrl.searchParams.get("id")?.trim() || "";
    if (!id) {
      return NextResponse.json(
        { success: false, error: "ID pengajuan wajib diisi." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const swaps = await getStoredJadwalSwaps();
    const target = swaps.find((s) => s.id === id);
    if (!target) {
      return NextResponse.json(
        { success: false, error: "Data pengajuan tidak ditemukan." },
        { status: 404, headers: NO_CACHE }
      );
    }

    const isAdmin = auth.user.role === "admin";
    const isOwner = target.requestedById === auth.user.id;
    if (!isAdmin && (!isOwner || target.status !== "PENDING")) {
      return NextResponse.json(
        { success: false, error: "Anda hanya dapat membatalkan pengajuan Menunggu milik sendiri." },
        { status: 403, headers: NO_CACHE }
      );
    }
    if (target.status === "APPROVED") {
      return NextResponse.json(
        { success: false, error: "Gunakan tombol Kembalikan untuk membatalkan pertukaran yang sudah disetujui." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const nextSwaps = await saveStoredJadwalSwaps(swaps.filter((s) => s.id !== id));
    return NextResponse.json(
      {
        success: true,
        message: "Pengajuan pertukaran dihapus.",
        swaps: nextSwaps,
      },
      { headers: NO_CACHE }
    );
  } catch (err) {
    console.error("DELETE /api/jadwal/swaps error:", err);
    return NextResponse.json(
      { success: false, error: "Gagal menghapus pengajuan." },
      { status: 500, headers: NO_CACHE }
    );
  }
}
