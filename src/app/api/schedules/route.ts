import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/security";
import { parseUserAgent, recordActivity } from "@/lib/activityLogService";
import {
  SHIFT_CODES,
  SHIFT_META,
  buildMonthScheduleMatrix,
  getShiftHoursLabel,
  isValidIsoDate,
  isValidPatternMode,
  isValidShiftCode,
  sanitizeShiftConfig,
  type ShiftCode,
  type ShiftScheduleConfig,
} from "@/lib/shiftSchedule";
import {
  canEditShiftSchedule,
  getStoredShiftConfig,
  saveShiftConfig,
} from "@/lib/shiftScheduleStore";

export const dynamic = "force-dynamic";

function getClientIp(request: NextRequest): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "103.155.196.63"
  );
}

async function buildScheduleExcelBuffer(
  config: ShiftScheduleConfig,
  year: number,
  singleMonth?: number
): Promise<Buffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "ACTIS NOC Schedule";
  wb.created = new Date();

  const months = singleMonth ? [singleMonth] : Array.from({ length: 12 }, (_, i) => i + 1);
  const sheetName = singleMonth
    ? `JADWAL ${String(singleMonth).padStart(2, "0")}-${year}`
    : `JADWAL 24JAM ${year}`;
  const ws = wb.addWorksheet(sheetName.slice(0, 31), {
    views: [{ state: "frozen", xSplit: 2, ySplit: 0 }],
    pageSetup: {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: singleMonth ? 1 : 0,
      paperSize: 9,
    },
  });

  // Column widths: A=Group, B=PIC, C..AG=Days 1..31, AH..AK=Summary P/S/M/L
  ws.getColumn(1).width = 12;
  ws.getColumn(2).width = 14;
  for (let d = 1; d <= 31; d++) ws.getColumn(d + 2).width = 4.2;
  for (let s = 34; s <= 37; s++) ws.getColumn(s).width = 5;

  const thinBorder = {
    top: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
    left: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
    bottom: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
    right: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
  };

  let cursorRow = 1;

  // Title banner
  ws.mergeCells(cursorRow, 1, cursorRow, 37);
  const titleCell = ws.getCell(cursorRow, 1);
  titleCell.value = singleMonth
    ? `JADWAL SHIFT NOC 24 JAM — ${buildMonthScheduleMatrix(config, year, singleMonth).monthName.toUpperCase()} ${year}`
    : `JADWAL SHIFT NOC 24 JAM — TAHUN ${year}`;
  titleCell.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  titleCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1E3A8A" },
  };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(cursorRow).height = 26;
  cursorRow += 2;

  for (const m of months) {
    const matrix = buildMonthScheduleMatrix(config, year, m);
    const totalDays = matrix.days.length;

    // Month header row
    ws.mergeCells(cursorRow, 1, cursorRow, totalDays + 2);
    const mTitle = ws.getCell(cursorRow, 1);
    mTitle.value = `${matrix.monthName.toUpperCase()} ${year} (${matrix.effectivePatternLabel})`;
    mTitle.font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
    mTitle.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE2E8F0" },
    };
    mTitle.alignment = { horizontal: "left", vertical: "middle" };
    mTitle.border = thinBorder;

    ws.mergeCells(cursorRow, 34, cursorRow, 37);
    const sumHeader = ws.getCell(cursorRow, 34);
    sumHeader.value = "TOTAL";
    sumHeader.font = { bold: true, size: 9, color: { argb: "FF334155" } };
    sumHeader.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE2E8F0" },
    };
    sumHeader.alignment = { horizontal: "center", vertical: "middle" };
    sumHeader.border = thinBorder;
    ws.getRow(cursorRow).height = 20;
    cursorRow++;

    // Weekday + day header row
    const headerRow = ws.getRow(cursorRow);
    headerRow.height = 20;
    const hGroup = headerRow.getCell(1);
    hGroup.value = "GRUP";
    const hPic = headerRow.getCell(2);
    hPic.value = "PIC";
    for (const c of [hGroup, hPic]) {
      c.font = { bold: true, size: 9, color: { argb: "FF334155" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
      c.alignment = { horizontal: "center", vertical: "middle" };
      c.border = thinBorder;
    }

    for (const d of matrix.days) {
      const cell = headerRow.getCell(d.day + 2);
      cell.value = `${d.day}`;
      cell.font = {
        bold: true,
        size: 9,
        color: { argb: d.isWeekend ? "FFBE123C" : "FF0F172A" },
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: d.isWeekend ? "FFFFF1F2" : "FFF8FAFC" },
      };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.border = thinBorder;
    }

    (["P", "S", "M", "L"] as const).forEach((k, idx) => {
      const c = headerRow.getCell(34 + idx);
      c.value = k;
      c.font = { bold: true, size: 9, color: { argb: "FF334155" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
      c.alignment = { horizontal: "center", vertical: "middle" };
      c.border = thinBorder;
    });
    cursorRow++;

    // Data rows
    for (const rowData of matrix.rows) {
      const row = ws.getRow(cursorRow);
      row.height = 19;

      const cGroup = row.getCell(1);
      cGroup.value = rowData.group.label;
      cGroup.font = { bold: true, size: 9, color: { argb: "FF0F172A" } };
      cGroup.alignment = { horizontal: "left", vertical: "middle" };
      cGroup.border = thinBorder;

      const cPic = row.getCell(2);
      cPic.value = rowData.group.pic;
      cPic.font = { bold: false, size: 9, color: { argb: "FF334155" } };
      cPic.alignment = { horizontal: "left", vertical: "middle" };
      cPic.border = thinBorder;

      for (const cellInfo of rowData.cells) {
        const meta = SHIFT_META[cellInfo.code];
        const cell = row.getCell(cellInfo.day + 2);
        cell.value = cellInfo.code;
        cell.font = {
          bold: true,
          size: 9,
          color: { argb: meta.excelFontArgb },
          italic: cellInfo.isOverride,
        };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: meta.excelFillArgb },
        };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = thinBorder;
      }

      (["P", "S", "M", "L"] as const).forEach((k, idx) => {
        const c = row.getCell(34 + idx);
        c.value = rowData.totals[k];
        c.font = { size: 9, color: { argb: "FF334155" } };
        c.alignment = { horizontal: "center", vertical: "middle" };
        c.border = thinBorder;
      });

      cursorRow++;
    }

    cursorRow++;
  }

  // Legend rows
  cursorRow++;
  const legendTitle = ws.getCell(cursorRow, 1);
  legendTitle.value = "KETERANGAN:";
  legendTitle.font = { bold: true, size: 9, color: { argb: "FF0F172A" } };
  cursorRow++;

  for (const code of SHIFT_CODES) {
    const meta = SHIFT_META[code];
    const badge = ws.getCell(cursorRow, 1);
    badge.value = code;
    badge.font = { bold: true, size: 9, color: { argb: meta.excelFontArgb } };
    badge.fill = { type: "pattern", pattern: "solid", fgColor: { argb: meta.excelFillArgb } };
    badge.alignment = { horizontal: "center", vertical: "middle" };
    badge.border = thinBorder;

    ws.mergeCells(cursorRow, 2, cursorRow, 6);
    const desc = ws.getCell(cursorRow, 2);
    const hrs = getShiftHoursLabel(code, config.shiftHours);
    desc.value = hrs ? `${meta.label} (${hrs})` : meta.label;
    desc.font = { size: 9, color: { argb: "FF334155" } };
    desc.alignment = { horizontal: "left", vertical: "middle" };
    desc.border = thinBorder;
    cursorRow++;
  }

  const rawBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(rawBuffer as ArrayBuffer);
}

/**
 * GET /api/schedules
 * Returns the centralized shift schedule configuration (or exports clean .xlsx via ?export=xlsx&year=YYYY&month=MM).
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const config = await getStoredShiftConfig();
    const { searchParams } = new URL(request.url);
    const exportType = searchParams.get("export");

    if (exportType === "xlsx") {
      const yearParam = Number(searchParams.get("year"));
      const year =
        Number.isInteger(yearParam) && yearParam >= 2024 && yearParam <= 2035
          ? yearParam
          : new Date().getFullYear();
      const monthParam = searchParams.get("month");
      const monthNum = monthParam ? Number(monthParam) : undefined;
      const singleMonth =
        monthNum && Number.isInteger(monthNum) && monthNum >= 1 && monthNum <= 12
          ? monthNum
          : undefined;

      const buffer = await buildScheduleExcelBuffer(config, year, singleMonth);
      const filename = singleMonth
        ? `Jadwal-Shift-NOC-${year}-${String(singleMonth).padStart(2, "0")}.xlsx`
        : `Jadwal-Shift-NOC-${year}.xlsx`;

      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json({
      success: true,
      config,
      canEdit: canEditShiftSchedule(auth.user.role),
    });
  } catch (err) {
    console.error("GET /api/schedules error:", err);
    return NextResponse.json(
      { success: false, error: "Gagal memuat jadwal shift." },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/schedules
 * Updates cell override, group/PIC list, shift hours/pattern, or resets monthly overrides.
 * Restricted to admin & noc_engineer.
 */
export async function PATCH(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  if (!canEditShiftSchedule(auth.user.role)) {
    return NextResponse.json(
      {
        success: false,
        error: "Hanya Administrator atau NOC Engineer yang dapat mengubah jadwal shift.",
      },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action : "";
    const current = await getStoredShiftConfig();

    if (action === "set_cell") {
      const date = body.date;
      const groupId = typeof body.groupId === "string" ? body.groupId.trim() : "";
      const code = body.code;

      if (!isValidIsoDate(date)) {
        return NextResponse.json(
          { success: false, error: "Format tanggal tidak valid (gunakan YYYY-MM-DD)." },
          { status: 400 }
        );
      }
      if (!current.groups.some((g) => g.id === groupId)) {
        return NextResponse.json(
          { success: false, error: "Grup shift tidak ditemukan." },
          { status: 404 }
        );
      }
      if (code !== null && code !== "" && !isValidShiftCode(code)) {
        return NextResponse.json(
          { success: false, error: "Kode shift tidak valid." },
          { status: 400 }
        );
      }

      const nextOverrides: Record<string, Record<string, ShiftCode>> = {
        ...current.overrides,
      };
      const perDay = { ...(nextOverrides[date] || {}) };
      if (code === null || code === "") {
        delete perDay[groupId];
      } else {
        perDay[groupId] = code;
      }
      if (Object.keys(perDay).length === 0) {
        delete nextOverrides[date];
      } else {
        nextOverrides[date] = perDay;
      }

      const saved = await saveShiftConfig(
        { ...current, overrides: nextOverrides },
        auth.user.nama
      );

      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email || null,
        ip_address: getClientIp(request),
        tipe: "SETTING_UPDATE",
        aktifitas: `Ubah jadwal shift ${date} (${groupId})`,
        detail: code ? `Set manual: ${code} (${SHIFT_META[code].label})` : "Reset ke pola otomatis",
        user_agent: parseUserAgent(request.headers.get("user-agent")),
      }).catch(() => {});

      return NextResponse.json({ success: true, config: saved });
    }

    if (action === "update_groups") {
      if (!Array.isArray(body.groups) || body.groups.length === 0) {
        return NextResponse.json(
          { success: false, error: "Minimal harus ada 1 grup shift." },
          { status: 400 }
        );
      }

      const next = sanitizeShiftConfig({
        ...current,
        groups: body.groups,
      });
      const saved = await saveShiftConfig(next, auth.user.nama);

      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email || null,
        ip_address: getClientIp(request),
        tipe: "SETTING_UPDATE",
        aktifitas: "Memperbarui daftar grup & PIC jadwal shift",
        detail: saved.groups.map((g) => `${g.label}: ${g.pic}`).join(", "),
        user_agent: parseUserAgent(request.headers.get("user-agent")),
      }).catch(() => {});

      return NextResponse.json({ success: true, config: saved });
    }

    if (action === "update_shifts") {
      const nextPattern = isValidPatternMode(body.patternMode)
        ? body.patternMode
        : current.patternMode;
      const nextHours =
        body.shiftHours && typeof body.shiftHours === "object"
          ? {
              ...current.shiftHours,
              ...(body.shiftHours as Record<string, unknown>),
            }
          : current.shiftHours;

      const next = sanitizeShiftConfig({
        ...current,
        patternMode: nextPattern,
        shiftHours: nextHours,
      });
      const saved = await saveShiftConfig(next, auth.user.nama);

      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email || null,
        ip_address: getClientIp(request),
        tipe: "SETTING_UPDATE",
        aktifitas: "Memperbarui pengaturan jam & pola jadwal shift",
        detail: `Pola: ${saved.patternMode} | P=${saved.shiftHours.P}, S=${saved.shiftHours.S}, M=${saved.shiftHours.M}`,
        user_agent: parseUserAgent(request.headers.get("user-agent")),
      }).catch(() => {});

      return NextResponse.json({ success: true, config: saved });
    }

    if (action === "reset_month_overrides") {
      const year = Number(body.year);
      const month = Number(body.month);
      if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
        return NextResponse.json(
          { success: false, error: "Bulan atau tahun tidak valid." },
          { status: 400 }
        );
      }
      const prefix = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-`;
      const nextOverrides: Record<string, Record<string, ShiftCode>> = {};
      let removedCount = 0;
      for (const [dateKey, val] of Object.entries(current.overrides)) {
        if (dateKey.startsWith(prefix)) {
          removedCount += Object.keys(val).length;
          continue;
        }
        nextOverrides[dateKey] = val;
      }

      const saved = await saveShiftConfig(
        { ...current, overrides: nextOverrides },
        auth.user.nama
      );

      recordActivity({
        nama_lengkap: auth.user.nama,
        email: auth.user.email || null,
        ip_address: getClientIp(request),
        tipe: "SETTING_UPDATE",
        aktifitas: `Reset override jadwal shift ${prefix.slice(0, 7)}`,
        detail: `${removedCount} perubahan manual dihapus`,
        user_agent: parseUserAgent(request.headers.get("user-agent")),
      }).catch(() => {});

      return NextResponse.json({ success: true, config: saved, removedCount });
    }

    return NextResponse.json(
      { success: false, error: "Aksi tidak dikenali." },
      { status: 400 }
    );
  } catch (err) {
    console.error("PATCH /api/schedules error:", err);
    return NextResponse.json(
      { success: false, error: "Gagal menyimpan perubahan jadwal shift." },
      { status: 500 }
    );
  }
}
