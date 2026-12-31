import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getRequestClientIp, requireAuth } from "@/lib/security";
import { parseUserAgent, recordActivity } from "@/lib/activityLogService";
import { getResolvedJadwalWithOwners } from "@/lib/shiftGroupStore";
import {
  getStoredAbsenRecords,
  saveStoredAbsenRecords,
} from "@/lib/absenStore";
import {
  computeLateMinutes,
  detectDeviceLabelFromUa,
  getWibDateParts,
  isValidDateKey,
  resolveShiftForUser,
  sanitizeTimeInput,
  type AbsenRecord,
} from "@/lib/absenUtils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

/**
 * GET /api/absen
 * Semua level akun login dapat melihat halaman Absen, status absen hari ini,
 * info shift dari Jadwal 24 Jam, dan daftar tabel absensi.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const wib = getWibDateParts(new Date());
    const [records, resolvedJadwal] = await Promise.all([
      getStoredAbsenRecords(),
      getResolvedJadwalWithOwners(),
    ]);

    const todayShift = resolveShiftForUser({
      schedule: resolvedJadwal.schedule,
      userName: auth.user.nama,
      wib,
      assignedShiftGroupId: resolvedJadwal.userShiftGroups[auth.user.id] || null,
    });

    const todayRecord =
      records.find(
        (r) => r.userId === auth.user.id && r.tanggal === wib.dateKey
      ) || null;

    const ua = request.headers.get("user-agent");
    const detectedDevice = detectDeviceLabelFromUa(ua);
    const detectedIp = getRequestClientIp(request);

    return NextResponse.json(
      {
        success: true,
        today: wib.dateKey,
        serverTimeWib: wib.timeHHMMSS,
        detectedDevice,
        detectedIp,
        todayShift,
        todayRecord,
        records,
        isAdmin: auth.user.role === "admin",
      },
      { headers: NO_CACHE }
    );
  } catch (err) {
    console.error("GET /api/absen error:", err);
    return NextResponse.json(
      { success: false, error: "Gagal memuat data absensi." },
      { status: 500, headers: NO_CACHE }
    );
  }
}

/**
 * POST /api/absen
 * Aksi pemilik akun (diambil otomatis dari user login, tidak bisa spoofing user lain):
 * - check_in: absen masuk (cek jam shift; jika telat wajib alasan terlambat)
 * - overtime_in: catat masuk lembur
 * - overtime_out: catat pulang lembur
 * - check_out: catat pulang (otomatis menutup pulangLembur jika lembur masih aktif)
 */
export async function POST(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => null);
    const action = typeof body?.action === "string" ? body.action.trim() : "";

    if (!["check_in", "overtime_in", "overtime_out", "check_out"].includes(action)) {
      return NextResponse.json(
        { success: false, error: "Aksi absen tidak valid." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const wib = getWibDateParts(new Date());
    const clientIp = getRequestClientIp(request);
    const rawUa = request.headers.get("user-agent");
    const deviceLabel = detectDeviceLabelFromUa(rawUa);
    const userAgentLog = parseUserAgent(rawUa);

    const [records, resolvedJadwal] = await Promise.all([
      getStoredAbsenRecords(),
      getResolvedJadwalWithOwners(),
    ]);

    const todayIdx = records.findIndex(
      (r) => r.userId === auth.user.id && r.tanggal === wib.dateKey
    );

    if (action === "check_in") {
      if (todayIdx !== -1) {
        return NextResponse.json(
          {
            success: false,
            error: `Anda sudah melakukan absen masuk hari ini pada pukul ${records[todayIdx].mulai} WIB.`,
          },
          { status: 400, headers: NO_CACHE }
        );
      }

      // Shift is strictly locked server-side from Pengaturan User Akses + Jadwal 24 Jam
      const shiftInfo = resolveShiftForUser({
        schedule: resolvedJadwal.schedule,
        userName: auth.user.nama,
        wib,
        assignedShiftGroupId: resolvedJadwal.userShiftGroups[auth.user.id] || null,
      });

      const lateMinutes = computeLateMinutes(
        shiftInfo.scheduledStart,
        wib,
        shiftInfo.shiftCode
      );
      const lateReason = String(body?.lateReason || "").trim().slice(0, 300);

      if (lateMinutes > 0 && lateReason.length < 3) {
        return NextResponse.json(
          {
            success: false,
            requiresLateReason: true,
            lateMinutes,
            scheduledStart: shiftInfo.scheduledStart,
            shiftCode: shiftInfo.shiftCode,
            shiftLabel: shiftInfo.shiftLabel,
            error: `Anda terlambat ${lateMinutes} menit dari jam masuk shift ${shiftInfo.shiftLabel} (${shiftInfo.scheduledStart} WIB). Wajib mengisi alasan terlambat.`,
          },
          { status: 400, headers: NO_CACHE }
        );
      }

      const latRaw = body?.latitude;
      const lngRaw = body?.longitude;
      const accRaw = body?.accuracyMeters;
      const latitude =
        typeof latRaw === "number" && Number.isFinite(latRaw) && latRaw >= -90 && latRaw <= 90
          ? Number(latRaw.toFixed(6))
          : null;
      const longitude =
        typeof lngRaw === "number" && Number.isFinite(lngRaw) && lngRaw >= -180 && lngRaw <= 180
          ? Number(lngRaw.toFixed(6))
          : null;
      const accuracyMeters =
        typeof accRaw === "number" && Number.isFinite(accRaw) && accRaw >= 0
          ? Math.round(accRaw)
          : null;

      if (latitude === null || longitude === null) {
        return NextResponse.json(
          {
            success: false,
            requiresGps: true,
            error:
              "Lokasi GPS wajib aktif untuk melakukan absen masuk. Aktifkan GPS perangkat dan izinkan akses lokasi di browser.",
          },
          { status: 400, headers: NO_CACHE }
        );
      }

      const rawLokasi = String(body?.lokasi || "").trim().slice(0, 220);
      const coordFallback = `${latitude}, ${longitude}${
        accuracyMeters !== null ? ` (±${accuracyMeters}m)` : ""
      }`;
      const lokasi = rawLokasi || coordFallback;

      const nowIso = new Date().toISOString();
      const newRecord: AbsenRecord = {
        id: `abs-${crypto.randomUUID()}`,
        userId: auth.user.id,
        userName: auth.user.nama,
        userEmail: auth.user.email,
        tanggal: wib.dateKey,
        lokasi,
        latitude,
        longitude,
        accuracyMeters,
        device: deviceLabel,
        ipAddress: clientIp,
        shiftCode: shiftInfo.shiftCode,
        shiftLabel: shiftInfo.shiftLabel,
        scheduledStart: shiftInfo.scheduledStart,
        mulai: wib.timeHHMMSS,
        pulang: null,
        masukLembur: null,
        pulangLembur: null,
        lateMinutes,
        lateReason: lateMinutes > 0 ? lateReason : null,
        createdAt: nowIso,
      };

      const nextRecords = await saveStoredAbsenRecords([newRecord, ...records]);
      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email,
        ip_address: clientIp,
        tipe: "UPDATE_DATA",
        aktifitas: `Absen Masuk (${wib.timeHHMMSS} WIB) — ${shiftInfo.shiftLabel}${
          lateMinutes > 0 ? ` [Telat ${lateMinutes} mnt]` : ""
        }`,
        detail: `Lokasi: ${lokasi} | Device: ${deviceLabel}${
          lateMinutes > 0 ? ` | Alasan: ${lateReason}` : ""
        }`,
        user_agent: userAgentLog,
      }).catch(() => {});

      return NextResponse.json(
        {
          success: true,
          message:
            lateMinutes > 0
              ? `Absen masuk tercatat pada ${wib.timeHHMMSS} WIB (terlambat ${lateMinutes} menit).`
              : `Absen masuk berhasil tercatat pada ${wib.timeHHMMSS} WIB.`,
          todayRecord: newRecord,
          records: nextRecords,
        },
        { headers: NO_CACHE }
      );
    }

    // Subsequent actions require an existing check-in record for today
    if (todayIdx === -1) {
      return NextResponse.json(
        { success: false, error: "Anda belum melakukan absen masuk hari ini." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const current = { ...records[todayIdx] };
    const nowIso = new Date().toISOString();
    let msg = "";

    if (action === "overtime_in") {
      if (current.pulang) {
        return NextResponse.json(
          { success: false, error: "Absen hari ini sudah ditutup (sudah Pulang)." },
          { status: 400, headers: NO_CACHE }
        );
      }
      if (current.masukLembur) {
        return NextResponse.json(
          {
            success: false,
            error: `Masuk lembur sudah tercatat pada pukul ${current.masukLembur} WIB.`,
          },
          { status: 400, headers: NO_CACHE }
        );
      }
      current.masukLembur = wib.timeHHMMSS;
      msg = `Masuk lembur tercatat pada ${wib.timeHHMMSS} WIB.`;
    } else if (action === "overtime_out") {
      if (!current.masukLembur) {
        return NextResponse.json(
          { success: false, error: "Anda belum menekan tombol Lembur hari ini." },
          { status: 400, headers: NO_CACHE }
        );
      }
      if (current.pulangLembur) {
        return NextResponse.json(
          {
            success: false,
            error: `Pulang lembur sudah tercatat pada pukul ${current.pulangLembur} WIB.`,
          },
          { status: 400, headers: NO_CACHE }
        );
      }
      current.pulangLembur = wib.timeHHMMSS;
      msg = `Pulang lembur tercatat pada ${wib.timeHHMMSS} WIB.`;
    } else if (action === "check_out") {
      if (current.pulang) {
        return NextResponse.json(
          {
            success: false,
            error: `Absen pulang sudah tercatat pada pukul ${current.pulang} WIB.`,
          },
          { status: 400, headers: NO_CACHE }
        );
      }
      current.pulang = wib.timeHHMMSS;
      if (current.masukLembur && !current.pulangLembur) {
        current.pulangLembur = wib.timeHHMMSS;
      }
      msg = `Absen pulang tercatat pada ${wib.timeHHMMSS} WIB. Terima kasih atas kerja kerasnya hari ini!`;
    }

    current.updatedAt = nowIso;
    records[todayIdx] = current;
    const nextRecords = await saveStoredAbsenRecords(records);

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: clientIp,
      tipe: "UPDATE_DATA",
      aktifitas: msg,
      detail: `Tanggal: ${current.tanggal} | Lokasi: ${current.lokasi} | Device: ${current.device}`,
      user_agent: userAgentLog,
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        message: msg,
        todayRecord: current,
        records: nextRecords,
      },
      { headers: NO_CACHE }
    );
  } catch (err) {
    console.error("POST /api/absen error:", err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Gagal menyimpan data absen.",
      },
      { status: 500, headers: NO_CACHE }
    );
  }
}

/**
 * PATCH /api/absen
 * Khusus level akun Administrator: mengedit data absensi yang sudah masuk ke tabel.
 */
export async function PATCH(request: NextRequest) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id) {
      return NextResponse.json(
        { success: false, error: "ID data absen wajib diisi." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const records = await getStoredAbsenRecords();
    const idx = records.findIndex((r) => r.id === id);
    if (idx === -1) {
      return NextResponse.json(
        { success: false, error: "Data absen tidak ditemukan." },
        { status: 404, headers: NO_CACHE }
      );
    }

    const existing = records[idx];
    let mulai = existing.mulai;
    let pulang = existing.pulang;
    let masukLembur = existing.masukLembur;
    let pulangLembur = existing.pulangLembur;

    try {
      if ("mulai" in body) {
        const parsedMulai = sanitizeTimeInput(body.mulai);
        if (!parsedMulai) {
          return NextResponse.json(
            { success: false, error: "Jam Mulai tidak boleh kosong." },
            { status: 400, headers: NO_CACHE }
          );
        }
        mulai = parsedMulai;
      }
      if ("pulang" in body) pulang = sanitizeTimeInput(body.pulang);
      if ("masukLembur" in body) masukLembur = sanitizeTimeInput(body.masukLembur);
      if ("pulangLembur" in body) pulangLembur = sanitizeTimeInput(body.pulangLembur);
    } catch (e) {
      return NextResponse.json(
        {
          success: false,
          error: e instanceof Error ? e.message : "Format jam tidak valid.",
        },
        { status: 400, headers: NO_CACHE }
      );
    }

    const nextTanggal =
      typeof body?.tanggal === "string" && body.tanggal.trim()
        ? body.tanggal.trim()
        : existing.tanggal;
    if (!isValidDateKey(nextTanggal)) {
      return NextResponse.json(
        { success: false, error: "Format tanggal tidak valid (gunakan YYYY-MM-DD)." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const updated: AbsenRecord = {
      ...existing,
      userName:
        typeof body?.userName === "string" && body.userName.trim()
          ? body.userName.trim().slice(0, 100)
          : existing.userName,
      lokasi:
        typeof body?.lokasi === "string"
          ? body.lokasi.trim().slice(0, 220) || "-"
          : existing.lokasi,
      device:
        typeof body?.device === "string"
          ? body.device.trim().slice(0, 140) || "-"
          : existing.device,
      tanggal: nextTanggal,
      mulai,
      pulang,
      masukLembur,
      pulangLembur,
      lateReason:
        "lateReason" in body
          ? String(body.lateReason || "").trim().slice(0, 300) || null
          : existing.lateReason,
      lateMinutes:
        typeof body?.lateMinutes === "number" && Number.isFinite(body.lateMinutes)
          ? Math.max(0, Math.round(body.lateMinutes))
          : existing.lateMinutes,
      editNote:
        typeof body?.editNote === "string"
          ? body.editNote.trim().slice(0, 200) || null
          : existing.editNote,
      updatedAt: new Date().toISOString(),
      updatedBy: auth.user.nama,
      updatedById: auth.user.id,
    };

    records[idx] = updated;
    // Keep table sorted newest tanggal then mulai desc
    records.sort((a, b) => {
      if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
      return b.mulai.localeCompare(a.mulai);
    });
    const nextRecords = await saveStoredAbsenRecords(records);

    const clientIp = getRequestClientIp(request);
    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: clientIp,
      tipe: "SETTING_UPDATE",
      aktifitas: `Edit Data Absen: ${updated.userName} (${updated.tanggal})`,
      detail: `Mulai: ${updated.mulai} | Pulang: ${updated.pulang || "-"} | Lembur: ${updated.masukLembur || "-"}-${updated.pulangLembur || "-"}${updated.editNote ? ` | Catatan: ${updated.editNote}` : ""}`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        message: `Data absen ${updated.userName} (${updated.tanggal}) berhasil diperbarui.`,
        record: updated,
        records: nextRecords,
      },
      { headers: NO_CACHE }
    );
  } catch (err) {
    console.error("PATCH /api/absen error:", err);
    return NextResponse.json(
      { success: false, error: "Gagal memperbarui data absen." },
      { status: 500, headers: NO_CACHE }
    );
  }
}

/**
 * DELETE /api/absen?id=...
 * Khusus level akun Administrator: menghapus baris data absen yang salah input.
 */
export async function DELETE(request: NextRequest) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (!auth.ok) return auth.response;

  try {
    const id = request.nextUrl.searchParams.get("id")?.trim() || "";
    if (!id) {
      return NextResponse.json(
        { success: false, error: "ID data absen wajib diisi." },
        { status: 400, headers: NO_CACHE }
      );
    }

    const records = await getStoredAbsenRecords();
    const target = records.find((r) => r.id === id);
    if (!target) {
      return NextResponse.json(
        { success: false, error: "Data absen tidak ditemukan." },
        { status: 404, headers: NO_CACHE }
      );
    }

    const nextRecords = await saveStoredAbsenRecords(records.filter((r) => r.id !== id));

    recordActivity({
      nama_lengkap: auth.user.nama,
      email: auth.user.email,
      ip_address: getRequestClientIp(request),
      tipe: "SETTING_UPDATE",
      aktifitas: `Hapus Data Absen: ${target.userName} (${target.tanggal})`,
      detail: `Mulai: ${target.mulai} | Lokasi: ${target.lokasi}`,
      user_agent: parseUserAgent(request.headers.get("user-agent")),
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        message: `Data absen ${target.userName} (${target.tanggal}) berhasil dihapus.`,
        records: nextRecords,
      },
      { headers: NO_CACHE }
    );
  } catch (err) {
    console.error("DELETE /api/absen error:", err);
    return NextResponse.json(
      { success: false, error: "Gagal menghapus data absen." },
      { status: 500, headers: NO_CACHE }
    );
  }
}
