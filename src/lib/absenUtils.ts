import {
  SHIFT_META,
  type JadwalSchedulePayload,
  type ShiftCode,
} from "@/lib/jadwalData";

export const ABSEN_SETTING_KEY = "actis_absen_records_v1";

export type AbsenShiftChoice = ShiftCode | "NON_SHIFT";

export interface AbsenRecord {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  tanggal: string; // YYYY-MM-DD (WIB)
  lokasi: string;
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
  device: string;
  ipAddress: string;
  shiftCode: AbsenShiftChoice;
  shiftLabel: string;
  scheduledStart: string | null; // HH:MM WIB (null for LIBUR / NON_SHIFT)
  mulai: string; // HH:MM:SS WIB
  pulang: string | null; // HH:MM:SS WIB
  masukLembur: string | null; // HH:MM:SS WIB
  pulangLembur: string | null; // HH:MM:SS WIB
  lateMinutes: number;
  lateReason: string | null;
  createdAt: string;
  updatedAt?: string | null;
  updatedBy?: string | null;
  updatedById?: string | null;
  editNote?: string | null;
}

export interface WibDateParts {
  dateKey: string; // YYYY-MM-DD
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number;
  minute: number;
  second: number;
  timeHHMM: string;
  timeHHMMSS: string;
  minutesFromMidnight: number;
}

export const SHIFT_START_HHMM: Record<Exclude<ShiftCode, "L">, string> = {
  P: "06:00",
  S: "14:00",
  M: "22:00",
};

export const NON_SHIFT_GROUP_ID = "non_shift";

/** 0 = Minggu, 1 = Senin, ..., 6 = Sabtu (WIB date key) */
export function getWibDayOfWeek(dateKey: string): number {
  const m = String(dateKey || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 1;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return dt.getUTCDay();
}

export function getNonShiftScheduleForDay(dateKey: string): {
  shiftLabel: string;
  hoursText: string;
  scheduledStart: string | null;
} {
  const dow = getWibDayOfWeek(dateKey);
  if (dow === 0) {
    return {
      shiftLabel: "LIBUR (Minggu)",
      hoursText: "-",
      scheduledStart: null,
    };
  }
  if (dow === 6) {
    return {
      shiftLabel: "NON-SHIFT (Sabtu)",
      hoursText: "09:00-14:00",
      scheduledStart: "09:00",
    };
  }
  return {
    shiftLabel: "NON-SHIFT",
    hoursText: "09:00-17:00",
    scheduledStart: "09:00",
  };
}

export function getWibDateParts(date: Date = new Date()): WibDateParts {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const pick = (type: string) =>
    parts.find((p) => p.type === type)?.value || "00";

  const year = parseInt(pick("year"), 10);
  const month = parseInt(pick("month"), 10);
  const day = parseInt(pick("day"), 10);
  let hour = parseInt(pick("hour"), 10);
  if (hour === 24) hour = 0;
  const minute = parseInt(pick("minute"), 10);
  const second = parseInt(pick("second"), 10);

  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    dateKey: `${year}-${pad(month)}-${pad(day)}`,
    year,
    month,
    day,
    hour,
    minute,
    second,
    timeHHMM: `${pad(hour)}:${pad(minute)}`,
    timeHHMMSS: `${pad(hour)}:${pad(minute)}:${pad(second)}`,
    minutesFromMidnight: hour * 60 + minute,
  };
}

export function formatAbsenDateId(dateKey: string): string {
  const m = String(dateKey || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey || "-";
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function parseHHMMToMinutes(hhmm: string | null | undefined): number | null {
  const m = String(hhmm || "").trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function normalizeUserMatchToken(text: string): string {
  return String(text || "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface ResolvedShiftInfo {
  source: "jadwal" | "manual" | "none";
  matchedGroupLabel: string | null;
  matchedMember: string | null;
  yearMismatch: boolean;
  scheduleYear: number;
  shiftCode: AbsenShiftChoice;
  shiftLabel: string;
  hoursText: string;
  scheduledStart: string | null; // HH:MM
}

export function resolveShiftForUser(params: {
  schedule: JadwalSchedulePayload;
  userName: string;
  wib: WibDateParts;
  assignedShiftGroupId?: string | null;
}): ResolvedShiftInfo {
  const { schedule, userName, wib, assignedShiftGroupId } = params;
  const yearMismatch = wib.year !== schedule.year;
  const cleanAssigned = String(assignedShiftGroupId || "").trim();

  const buildNonShiftInfo = (
    matchedGroupLabel: string | null = null,
    matchedMember: string | null = null
  ): ResolvedShiftInfo => {
    const ns = getNonShiftScheduleForDay(wib.dateKey);
    return {
      source: "jadwal",
      matchedGroupLabel,
      matchedMember,
      yearMismatch: false,
      scheduleYear: schedule.year,
      shiftCode: ns.scheduledStart ? "NON_SHIFT" : "L",
      shiftLabel: ns.shiftLabel,
      hoursText: ns.hoursText,
      scheduledStart: ns.scheduledStart,
    };
  };

  // 1. Explicit assignment to Non-Shift from Pengaturan User Akses
  if (cleanAssigned === NON_SHIFT_GROUP_ID) {
    return buildNonShiftInfo("NON-SHIFT", userName);
  }

  // 2. Explicit assignment to a Shift Group (g1..g4) from Pengaturan User Akses
  if (cleanAssigned) {
    const explicitGroup = schedule.groups.find((g) => g.id === cleanAssigned);
    if (explicitGroup) {
      if (yearMismatch) {
        return {
          source: "jadwal",
          matchedGroupLabel: explicitGroup.label,
          matchedMember: explicitGroup.member,
          yearMismatch: true,
          scheduleYear: schedule.year,
          shiftCode: "L",
          shiftLabel: `MENUNGGU JADWAL ${schedule.year}`,
          hoursText: "-",
          scheduledStart: null,
        };
      }
      const monthObj = schedule.months.find((m) => m.month === wib.month);
      const rawCode = (monthObj?.shifts?.[explicitGroup.id]?.[wib.day - 1] || "L") as ShiftCode;
      const meta = SHIFT_META[rawCode] || SHIFT_META.L;
      return {
        source: "jadwal",
        matchedGroupLabel: explicitGroup.label,
        matchedMember: explicitGroup.member,
        yearMismatch: false,
        scheduleYear: schedule.year,
        shiftCode: rawCode,
        shiftLabel: meta.label,
        hoursText: meta.hours,
        scheduledStart: rawCode === "L" ? null : SHIFT_START_HHMM[rawCode],
      };
    }
  }

  // 3. Fallback when user hasn't been assigned yet: check name match on schedule year, else Non-Shift
  const normalizedUser = normalizeUserMatchToken(userName);
  const userTokens = normalizedUser.split(" ").filter((t) => t.length >= 2);
  const matchedGroup = schedule.groups.find((g) => {
    const memberNorm = normalizeUserMatchToken(g.member);
    if (!memberNorm) return false;
    if (normalizedUser === memberNorm) return true;
    if (normalizedUser.includes(memberNorm) && memberNorm.length >= 3) return true;
    const memberTokens = memberNorm.split(" ").filter((t) => t.length >= 3);
    return memberTokens.some((mt) => userTokens.includes(mt));
  });

  if (matchedGroup && !yearMismatch) {
    const monthObj = schedule.months.find((m) => m.month === wib.month);
    const rawCode = (monthObj?.shifts?.[matchedGroup.id]?.[wib.day - 1] || "L") as ShiftCode;
    const meta = SHIFT_META[rawCode] || SHIFT_META.L;
    return {
      source: "jadwal",
      matchedGroupLabel: matchedGroup.label,
      matchedMember: matchedGroup.member,
      yearMismatch: false,
      scheduleYear: schedule.year,
      shiftCode: rawCode,
      shiftLabel: meta.label,
      hoursText: meta.hours,
      scheduledStart: rawCode === "L" ? null : SHIFT_START_HHMM[rawCode],
    };
  }

  return buildNonShiftInfo(null, null);
}

/**
 * Computes late minutes against the scheduled shift start time in WIB.
 * For regular shifts (P 06:00, S 14:00, M 22:00) and Non-Shift (Sen-Jum/Sabtu 09:00),
 * clocking in at or before start returns 0.
 * Clocking in after start returns positive minutes late.
 */
export function computeLateMinutes(
  scheduledStart: string | null | undefined,
  actualWib: WibDateParts,
  shiftCode?: AbsenShiftChoice
): number {
  if (!scheduledStart || shiftCode === "L") {
    return 0;
  }
  const startMin = parseHHMMToMinutes(scheduledStart);
  if (startMin === null) return 0;

  // Handle overnight Shift M (22:00-06:00) if clocked in shortly after midnight (00:00..05:59)
  if (shiftCode === "M" && actualWib.hour < 6) {
    return actualWib.minutesFromMidnight + (24 * 60 - startMin);
  }

  const diff = actualWib.minutesFromMidnight - startMin;
  return diff > 0 ? diff : 0;
}

export function formatLateDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0 && m > 0) return `${h} jam ${m} mnt`;
  if (h > 0) return `${h} jam`;
  return `${m} mnt`;
}

export function detectDeviceLabelFromUa(ua: string | null | undefined): string {
  if (!ua) return "Browser Tidak Dikenal";

  let browser = "Browser";
  if (ua.includes("Edg/")) {
    const m = ua.match(/Edg\/(\d+)/);
    browser = `Edge ${m ? m[1] : ""}`;
  } else if (ua.includes("OPR/") || ua.includes("Opera/")) {
    const m = ua.match(/(?:OPR|Opera)\/(\d+)/);
    browser = `Opera ${m ? m[1] : ""}`;
  } else if (ua.includes("Chrome/") && !ua.includes("Edg/")) {
    const m = ua.match(/Chrome\/(\d+)/);
    browser = `Chrome ${m ? m[1] : ""}`;
  } else if (ua.includes("Firefox/")) {
    const m = ua.match(/Firefox\/(\d+)/);
    browser = `Firefox ${m ? m[1] : ""}`;
  } else if (ua.includes("Safari/") && !ua.includes("Chrome/")) {
    const m = ua.match(/Version\/(\d+)/);
    browser = `Safari ${m ? m[1] : ""}`;
  }

  let os = "Device";
  if (ua.includes("Windows")) os = "Windows";
  else if (ua.includes("Android")) os = "Android";
  else if (ua.includes("iPhone")) os = "iOS (iPhone)";
  else if (ua.includes("iPad")) os = "iPadOS";
  else if (ua.includes("Macintosh") || ua.includes("Mac OS")) os = "macOS";
  else if (ua.includes("Linux")) os = "Linux";

  const isTablet = /iPad|Tablet|PlayBook|Silk/i.test(ua);
  const isMobile = !isTablet && /Mobi|Android|iPhone|iPod/i.test(ua);
  const form = isTablet ? "Tablet" : isMobile ? "Mobile" : "Desktop";

  return `${browser.trim()} · ${os} (${form})`;
}

export function sanitizeTimeInput(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === "-") return null;
  const m = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) {
    throw new Error(`Format jam '${trimmed}' tidak valid. Gunakan HH:MM atau HH:MM:SS.`);
  }
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const sec = m[3] !== undefined ? parseInt(m[3], 10) : 0;
  if (h < 0 || h > 23 || min < 0 || min > 59 || sec < 0 || sec > 59) {
    throw new Error(`Nilai jam '${trimmed}' di luar batas 00:00:00 - 23:59:59.`);
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(min)}:${pad(sec)}`;
}

export function isValidDateKey(raw: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(raw || "").trim());
}
